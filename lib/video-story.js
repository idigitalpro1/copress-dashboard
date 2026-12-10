import { publicCatalog, readCatalog } from './video-feed.js';
import { readVideoStorySession, videoStoryAuthConfig } from './video-story-auth.js';

const MAX_REQUEST_BYTES = 20_000;
const MAX_VIDEO_BYTES = 50_000_000;
const DEFAULT_MODEL = 'gemini-3.8-flash';
const DEFAULT_VIDEO_HOSTS = new Set(['storage.googleapis.com']);
const sleep = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

function json(res, status, body) {
  res.statusCode = status;
  res.end(JSON.stringify(body));
}

async function readJson(req) {
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > MAX_REQUEST_BYTES) throw new Error('request-too-large');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function parseRequest(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('invalid-request');
  const allowed = new Set(['video_id', 'length', 'notes']);
  if (Object.keys(raw).some(key => !allowed.has(key))) throw new Error('invalid-request');
  const videoId = typeof raw.video_id === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(raw.video_id) ? raw.video_id : '';
  const length = ['brief', 'standard', 'extended'].includes(raw.length) ? raw.length : 'standard';
  const notes = typeof raw.notes === 'string' ? raw.notes.trim() : '';
  if (!videoId || notes.length > 2_000) throw new Error('invalid-request');
  return { videoId, length, notes };
}

function allowedVideoUrl(rawUrl, env) {
  const url = new URL(rawUrl);
  const configured = (env.VIDEO_STORY_ALLOWED_HOSTS || '').split(',').map(value => value.trim().toLowerCase()).filter(Boolean);
  const hosts = configured.length ? new Set(configured) : DEFAULT_VIDEO_HOSTS;
  if (url.protocol !== 'https:' || url.username || url.password || !hosts.has(url.hostname.toLowerCase())) throw new Error('unsupported-video-host');
  return url;
}

async function readVideo(url, fetchImpl) {
  const response = await fetchImpl(url, {
    headers: { Accept: 'video/mp4' }, redirect: 'error', signal: AbortSignal.timeout(30_000),
  });
  const declared = Number(response.headers.get('content-length') || 0);
  const mimeType = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!response.ok || !response.body || mimeType !== 'video/mp4' || declared > MAX_VIDEO_BYTES) throw new Error('video-unavailable');
  const reader = response.body.getReader();
  const chunks = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_VIDEO_BYTES) { await reader.cancel(); throw new Error('video-too-large'); }
      chunks.push(Buffer.from(value));
    }
  } finally { reader.releaseLock(); }
  return { bytes: Buffer.concat(chunks), mimeType };
}

async function uploadVideo(video, item, apiKey, fetchImpl) {
  const start = await fetchImpl('https://generativelanguage.googleapis.com/upload/v1beta/files', {
    method: 'POST',
    headers: {
      'content-type': 'application/json', 'x-goog-api-key': apiKey,
      'x-goog-upload-protocol': 'resumable', 'x-goog-upload-command': 'start',
      'x-goog-upload-header-content-length': String(video.bytes.length),
      'x-goog-upload-header-content-type': video.mimeType,
    },
    body: JSON.stringify({ file: { display_name: item.id } }),
    signal: AbortSignal.timeout(15_000),
  });
  const uploadUrl = start.headers.get('x-goog-upload-url');
  if (!start.ok || !uploadUrl) throw new Error('ai-upload-start-failed');
  const uploaded = await fetchImpl(uploadUrl, {
    method: 'POST',
    headers: {
      'content-length': String(video.bytes.length), 'content-type': video.mimeType,
      'x-goog-upload-offset': '0', 'x-goog-upload-command': 'upload, finalize',
    },
    body: video.bytes,
    signal: AbortSignal.timeout(60_000),
  });
  if (!uploaded.ok) throw new Error('ai-upload-failed');
  const body = await uploaded.json();
  if (!body.file?.name || !body.file?.uri) throw new Error('ai-upload-invalid');
  return body.file;
}

async function waitForFile(file, apiKey, fetchImpl, pause) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    if (file.state === 'ACTIVE') return file;
    if (file.state === 'FAILED') throw new Error('ai-video-processing-failed');
    await pause(1_000);
    const response = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/${file.name}`, {
      headers: { 'x-goog-api-key': apiKey }, signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error('ai-video-status-failed');
    file = await response.json();
  }
  throw new Error('ai-video-processing-timeout');
}

const storySchema = {
  type: 'object',
  properties: {
    headline: { type: 'string', description: 'Accurate draft headline without unverified names, places, dates, or claims.' },
    dek: { type: 'string', description: 'One-sentence summary that remains inside the evidence.' },
    body: { type: 'string', description: 'News story draft in plain text, with attribution and no invented details.' },
    visual_observations: { type: 'array', items: { type: 'string' }, description: 'Directly visible or audible observations with timestamps when useful.' },
    verification_questions: { type: 'array', items: { type: 'string' }, description: 'Facts an editor must confirm before publication.' },
    suggested_caption: { type: 'string', description: 'Conservative video caption with source credit.' },
  },
  required: ['headline', 'dek', 'body', 'visual_observations', 'verification_questions', 'suggested_caption'],
  additionalProperties: false,
};

function storyPrompt(item, length, notes) {
  const target = { brief: '150 to 250', standard: '350 to 550', extended: '650 to 900' }[length];
  return `You are a Colorado local-news drafting assistant. Analyze both the audio and visuals in the supplied video and prepare an editor-review draft of ${target} words.

Hard rules:
- Use only details directly visible or audible in the video plus the public metadata below.
- Do not guess identities, location, date, event name, results, crowd size, quotes, or motive.
- Attribute the footage to the listed credit. Treat reporter notes as leads that still require verification.
- If the evidence does not support a full news story, say so in the draft and focus on what is observable.
- Keep uncertainty explicit. The result is a draft and must not claim publication or approval.

Public metadata:
Title: ${item.title}
Description: ${item.description || 'None provided'}
Credit: ${item.credit}
Published metadata timestamp: ${item.published_at}
Reporter notes: ${notes || 'None provided'}`;
}

function extractOutput(body) {
  if (typeof body.output_text === 'string') return body.output_text;
  for (const step of body.steps || []) {
    for (const content of step.content || []) if (content.type === 'text' && typeof content.text === 'string') return content.text;
  }
  for (const candidate of body.candidates || []) {
    for (const part of candidate.content?.parts || []) if (typeof part.text === 'string') return part.text;
  }
  throw new Error('ai-empty-response');
}

function validateDraft(raw) {
  const draft = JSON.parse(raw);
  const requiredStrings = [['headline', 200], ['dek', 400], ['body', 15_000], ['suggested_caption', 500]];
  for (const [key, max] of requiredStrings) {
    if (typeof draft[key] !== 'string' || !draft[key].trim() || draft[key].length > max) throw new Error('ai-invalid-draft');
    draft[key] = draft[key].trim();
  }
  for (const key of ['visual_observations', 'verification_questions']) {
    if (!Array.isArray(draft[key]) || draft[key].length > 20 || draft[key].some(value => typeof value !== 'string' || !value.trim() || value.length > 500)) throw new Error('ai-invalid-draft');
    draft[key] = draft[key].map(value => value.trim());
  }
  return draft;
}

async function generateStory({ item, media, length, notes, apiKey, model, fetchImpl }) {
  const videoInput = { type: 'video', uri: media.uri, processing: { type: 'static', fps: 1 } };
  if (media.mimeType) videoInput.mime_type = media.mimeType;
  const input = [
    videoInput,
    { type: 'text', text: storyPrompt(item, length, notes) },
  ];
  const response = await fetchImpl('https://generativelanguage.googleapis.com/v1beta/interactions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      model, input,
      response_format: { type: 'text', mime_type: 'application/json', schema: storySchema },
    }),
    signal: AbortSignal.timeout(90_000),
  });
  if (!response.ok) throw new Error('ai-generation-failed');
  return validateDraft(extractOutput(await response.json()));
}

export function createVideoStoryHandler({ load = readCatalog, fetchImpl = fetch, env = process.env, pause = sleep, clock = Date.now, authenticate } = {}) {
  const resolveSession = authenticate || (req => readVideoStorySession(req, env, clock()));
  return async function handler(req, res) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const configured = Boolean(env.GOOGLE_AGENT_API_KEY);
    const auth = videoStoryAuthConfig(env);
    if (req.method === 'GET' || req.method === 'HEAD') {
      res.statusCode = configured && auth.enabled ? 200 : 503;
      res.end(req.method === 'HEAD' ? undefined : JSON.stringify({
        enabled: configured && auth.enabled, review_required: true, requires_google_sign_in: true,
        workspace_domain: auth.workspaceDomain,
        reason: !configured ? 'Google/Aiace video drafting is not configured.' : auth.enabled ? undefined : 'Google Workspace sign-in is not configured.',
      }));
      return;
    }
    if (req.method === 'OPTIONS') { res.statusCode = 204; res.end(); return; }
    if (req.method !== 'POST') { res.setHeader('Allow', 'GET, HEAD, POST, OPTIONS'); json(res, 405, { error: 'Method not allowed.' }); return; }
    if (!configured || !auth.enabled) { json(res, 503, { error: 'AI story drafting and Google Workspace sign-in must be configured on this server.' }); return; }
    const editor = resolveSession(req);
    if (!editor) { json(res, 401, { error: `Sign in with a verified @${auth.workspaceDomain} Google Workspace account.`, requires_google_sign_in: true }); return; }
    if (!String(req.headers?.['content-type'] || '').toLowerCase().startsWith('application/json')) {
      json(res, 415, { error: 'Use application/json.' }); return;
    }
    let request;
    try { request = parseRequest(await readJson(req)); }
    catch { json(res, 400, { error: 'Choose a published video, length, and optional notes under 2,000 characters.' }); return; }
    let item;
    try {
      const { catalog } = await load();
      item = publicCatalog(catalog, clock()).find(video => video.id === request.videoId);
    } catch { json(res, 503, { error: 'The video catalog is temporarily unavailable.' }); return; }
    if (!item) { json(res, 404, { error: 'That published video is not available.' }); return; }
    if (item.kind === 'live') { json(res, 422, { error: 'Record the live stream before generating a story draft.' }); return; }
    if (!['mp4', 'youtube'].includes(item.playback.type)) { json(res, 422, { error: 'AI drafting currently supports MP4 and YouTube videos.' }); return; }

    let uploaded;
    try {
      let media;
      if (item.playback.type === 'youtube') {
        media = { uri: `https://www.youtube.com/watch?v=${item.playback.video_id}` };
      } else {
        const url = allowedVideoUrl(item.playback.url, env);
        const video = await readVideo(url, fetchImpl);
        uploaded = await uploadVideo(video, item, env.GOOGLE_AGENT_API_KEY, fetchImpl);
        media = await waitForFile(uploaded, env.GOOGLE_AGENT_API_KEY, fetchImpl, pause);
      }
      const model = env.GOOGLE_AGENT_MODEL || env.GEMINI_MODEL || DEFAULT_MODEL;
      const draft = await generateStory({ item, media, ...request, apiKey: env.GOOGLE_AGENT_API_KEY, model, fetchImpl });
      json(res, 200, { version: 1, status: 'draft', review_required: true, video_id: item.id, model, editor: editor.email, draft });
    } catch {
      json(res, 502, { error: 'The AI draft could not be generated. The video and existing metadata were not changed.' });
    } finally {
      if (uploaded?.name) {
        await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/${uploaded.name}`, {
          method: 'DELETE', headers: { 'x-goog-api-key': env.GOOGLE_AGENT_API_KEY }, signal: AbortSignal.timeout(10_000),
        }).catch(() => {});
      }
    }
  };
}
