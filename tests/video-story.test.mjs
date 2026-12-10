import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { createVideoStoryHandler } from '../api/video-story.js';

const now = Date.parse('2026-09-28T20:00:00Z');
const clip = overrides => ({
  id: 'field-report', title: 'Rodeo from the sidelines', description: 'Footage from the field.',
  creator: 'paul-hill', credit: 'Paul Hill · Colorado News Press', publications: ['network'], towns: [],
  status: 'published', published_at: '2026-09-28T18:00:00Z', kind: 'recorded',
  playback: { type: 'mp4', url: 'https://media.example.org/report.mp4' }, captions: [], ...overrides,
});
const catalog = items => ({ version: 1, items });
const load = async () => ({ catalog: catalog([clip()]), source: 'test' });

function request(method, body, headers = method === 'POST' ? { 'content-type': 'application/json' } : {}) {
  const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]);
  Object.assign(req, { method, url: '/api/video-story', headers });
  return req;
}
function response() {
  return { headers: {}, statusCode: 0, body: undefined, setHeader(key, value) { this.headers[key] = value; }, end(value) { this.body = value; } };
}

test('video story health is honest when Google/Aiace is not configured', async () => {
  const handler = createVideoStoryHandler({ load, env: {} });
  const res = response();
  await handler(request('GET'), res);
  assert.equal(res.statusCode, 503);
  assert.deepEqual(JSON.parse(res.body), {
    enabled: false, review_required: true, requires_google_sign_in: true,
    workspace_domain: 'villagerpublishing.com',
    reason: 'Google/Aiace video drafting is not configured.',
  });
});

test('generation requires a verified Google Workspace session', async () => {
  const handler = createVideoStoryHandler({
    load, env: { GOOGLE_AGENT_API_KEY: 'server-only', GOOGLE_AUTH_CLIENT_ID: 'client.apps.googleusercontent.com', VIDEO_STORY_SESSION_SECRET: 'test-session-secret-at-least-32-chars' },
  });
  const res = response();
  await handler(request('POST', { video_id: 'field-report' }, { 'content-type': 'application/json' }), res);
  assert.equal(res.statusCode, 401);
  assert.equal(JSON.parse(res.body).requires_google_sign_in, true);
});

test('requests select only a published catalog ID and never accept a client URL', async () => {
  let calls = 0;
  const handler = createVideoStoryHandler({
    load, env: { GOOGLE_AGENT_API_KEY: 'server-only', GOOGLE_AUTH_CLIENT_ID: 'client.apps.googleusercontent.com', VIDEO_STORY_SESSION_SECRET: 'test-session-secret-at-least-32-chars' },
    authenticate: () => ({ email: 'editor@villagerpublishing.com' }),
    fetchImpl: async () => { calls += 1; throw new Error('should not fetch'); },
  });
  const unknown = response();
  await handler(request('POST', { video_id: 'missing' }), unknown);
  assert.equal(unknown.statusCode, 404);
  const injected = response();
  await handler(request('POST', { video_id: 'field-report', url: 'https://attacker.invalid/video.mp4' }), injected);
  assert.equal(injected.statusCode, 400);
  assert.equal(calls, 0);
});

test('MP4 generation uploads the catalog video, returns a review draft, and removes the AI file', async () => {
  const draft = {
    headline: 'Rodeo action unfolds in mountain setting',
    dek: 'Footage credited to Paul Hill shows riders and spectators at an outdoor arena.',
    body: 'AI DRAFT — Footage credited to Paul Hill shows rodeo activity in an outdoor arena. The event, location and participants require confirmation before publication.',
    visual_observations: ['00:04 — A rider moves through an outdoor arena.'],
    verification_questions: ['What is the event name and location?'],
    suggested_caption: 'Rodeo footage shared by Paul Hill. Event details require editorial confirmation.',
  };
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url: String(url), options });
    if (String(url) === 'https://media.example.org/report.mp4') {
      return new Response(Buffer.from('video-bytes'), { headers: { 'content-type': 'video/mp4', 'content-length': '11' } });
    }
    if (String(url).endsWith('/upload/v1beta/files')) {
      return new Response('', { headers: { 'x-goog-upload-url': 'https://upload.example/session' } });
    }
    if (String(url) === 'https://upload.example/session') {
      return Response.json({ file: { name: 'files/test-video', uri: 'https://files.example/test-video', mimeType: 'video/mp4', state: 'ACTIVE' } });
    }
    if (String(url).endsWith('/v1beta/interactions')) {
      return Response.json({ steps: [{ content: [{ type: 'text', text: JSON.stringify(draft) }] }] });
    }
    if (String(url).endsWith('/v1beta/files/test-video') && options.method === 'DELETE') return new Response('', { status: 204 });
    throw new Error(`Unexpected request: ${url}`);
  };
  const handler = createVideoStoryHandler({
    load, fetchImpl, clock: () => now,
    env: { GOOGLE_AGENT_API_KEY: 'server-only', GOOGLE_AGENT_MODEL: 'gemini-test', VIDEO_STORY_ALLOWED_HOSTS: 'media.example.org', GOOGLE_AUTH_CLIENT_ID: 'client.apps.googleusercontent.com', VIDEO_STORY_SESSION_SECRET: 'test-session-secret-at-least-32-chars' },
    authenticate: () => ({ email: 'editor@villagerpublishing.com' }),
    pause: async () => {},
  });
  const res = response();
  await handler(request('POST', { video_id: 'field-report', length: 'brief', notes: 'Confirm the arena and event name.' }), res);
  assert.equal(res.statusCode, 200);
  const body = JSON.parse(res.body);
  assert.equal(body.status, 'draft');
  assert.equal(body.review_required, true);
  assert.equal(body.model, 'gemini-test');
  assert.equal(body.editor, 'editor@villagerpublishing.com');
  assert.deepEqual(body.draft, draft);
  assert.equal(calls.at(-1).options.method, 'DELETE');
  const interaction = JSON.parse(calls.find(call => call.url.endsWith('/v1beta/interactions')).options.body);
  assert.equal(interaction.input[0].type, 'video');
  assert.match(interaction.input[1].text, /Confirm the arena/);
  assert.doesNotMatch(JSON.stringify(calls), /attacker|approval_token|internal_notes/);
});
