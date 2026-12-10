import { createHmac, timingSafeEqual } from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';

const COOKIE_NAME = 'cnp_video_editor';
const SESSION_SECONDS = 8 * 60 * 60;
const MAX_BODY_BYTES = 24_000;

function json(res, status, body) {
  res.statusCode = status;
  res.end(JSON.stringify(body));
}

function sign(value, secret) {
  return createHmac('sha256', secret).update(value).digest('base64url');
}

function safeEqual(a, b) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function videoStoryAuthConfig(env = process.env) {
  const clientId = env.GOOGLE_AUTH_CLIENT_ID || env.AUTH_GOOGLE_ID || '';
  const sessionSecret = env.VIDEO_STORY_SESSION_SECRET || env.AUTH_SECRET || '';
  const workspaceDomain = (env.GOOGLE_WORKSPACE_DOMAIN || 'villagerpublishing.com').trim().toLowerCase();
  return { clientId, sessionSecret, workspaceDomain, enabled: Boolean(clientId && sessionSecret.length >= 32) };
}

function serializeSession(user, secret, now) {
  const expiresAt = Math.min(now + SESSION_SECONDS * 1_000, user.googleExpiresAt);
  const payload = Buffer.from(JSON.stringify({
    sub: user.sub, email: user.email, name: user.name, hd: user.hd, exp: expiresAt,
  })).toString('base64url');
  return `${payload}.${sign(payload, secret)}`;
}

function cookieValue(req) {
  const cookies = String(req.headers?.cookie || '').split(';');
  for (const cookie of cookies) {
    const [name, ...parts] = cookie.trim().split('=');
    if (name === COOKIE_NAME) {
      try { return decodeURIComponent(parts.join('=')); } catch { return ''; }
    }
  }
  return '';
}

export function readVideoStorySession(req, env = process.env, now = Date.now()) {
  const { enabled, sessionSecret, workspaceDomain } = videoStoryAuthConfig(env);
  if (!enabled) return null;
  const [payload, signature] = cookieValue(req).split('.');
  if (!payload || !signature || !safeEqual(signature, sign(payload, sessionSecret))) return null;
  try {
    const session = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!session.sub || !session.email || session.hd !== workspaceDomain || !Number.isFinite(session.exp) || session.exp <= now) return null;
    return { sub: session.sub, email: session.email, name: session.name || session.email, hd: session.hd };
  } catch { return null; }
}

async function readJson(req) {
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > MAX_BODY_BYTES) throw new Error('request-too-large');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

async function verifyGoogleCredential(credential, clientId) {
  const client = new OAuth2Client(clientId);
  const ticket = await client.verifyIdToken({ idToken: credential, audience: clientId });
  return ticket.getPayload();
}

export function createVideoStoryAuthHandler({ env = process.env, verifier = verifyGoogleCredential, clock = Date.now } = {}) {
  return async function handler(req, res) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const config = videoStoryAuthConfig(env);
    const session = readVideoStorySession(req, env, clock());
    if (req.method === 'GET' || req.method === 'HEAD') {
      res.statusCode = config.enabled ? 200 : 503;
      res.end(req.method === 'HEAD' ? undefined : JSON.stringify({
        enabled: config.enabled,
        client_id: config.enabled ? config.clientId : undefined,
        workspace_domain: config.workspaceDomain,
        authenticated: Boolean(session),
        user: session ? { email: session.email, name: session.name } : undefined,
        reason: config.enabled ? undefined : 'Google Workspace sign-in is not configured on this server.',
      }));
      return;
    }
    if (req.method === 'OPTIONS') { res.statusCode = 204; res.end(); return; }
    if (req.method === 'DELETE') {
      const secure = env.NODE_ENV === 'production' || env.VERCEL_ENV === 'production' || req.headers?.['x-forwarded-proto'] === 'https';
      res.setHeader('Set-Cookie', `${COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${secure ? '; Secure' : ''}`);
      json(res, 200, { authenticated: false });
      return;
    }
    if (req.method !== 'POST') { res.setHeader('Allow', 'GET, HEAD, POST, DELETE, OPTIONS'); json(res, 405, { error: 'Method not allowed.' }); return; }
    if (!config.enabled) { json(res, 503, { error: 'Google Workspace sign-in is not configured.' }); return; }
    if (!String(req.headers?.['content-type'] || '').toLowerCase().startsWith('application/json')) { json(res, 415, { error: 'Use application/json.' }); return; }
    try {
      const body = await readJson(req);
      const credential = typeof body?.credential === 'string' && body.credential.length <= 20_000 ? body.credential : '';
      if (!credential) throw new Error('invalid-credential');
      const payload = await verifier(credential, config.clientId);
      const email = String(payload?.email || '').trim().toLowerCase();
      const hd = String(payload?.hd || '').trim().toLowerCase();
      const now = clock();
      const googleExpiresAt = Number(payload?.exp) * 1_000;
      if (!payload?.sub || payload.email_verified !== true || hd !== config.workspaceDomain || !email.endsWith(`@${config.workspaceDomain}`) || !Number.isFinite(googleExpiresAt) || googleExpiresAt <= now) throw new Error('wrong-workspace');
      const value = serializeSession({
        sub: String(payload.sub), email, name: String(payload.name || email).slice(0, 160), hd,
        googleExpiresAt,
      }, config.sessionSecret, now);
      const maxAge = Math.max(0, Math.min(SESSION_SECONDS, Math.floor(Number(payload.exp) - now / 1_000)));
      const secure = env.NODE_ENV === 'production' || env.VERCEL_ENV === 'production' || req.headers?.['x-forwarded-proto'] === 'https';
      res.setHeader('Set-Cookie', `${COOKIE_NAME}=${encodeURIComponent(value)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`);
      json(res, 200, { authenticated: true, user: { email, name: String(payload.name || email).slice(0, 160) } });
    } catch {
      json(res, 403, { error: `Use a verified @${config.workspaceDomain} Google Workspace account.` });
    }
  };
}
