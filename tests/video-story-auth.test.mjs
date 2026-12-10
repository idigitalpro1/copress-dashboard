import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { createVideoStoryAuthHandler } from '../api/video-story-auth.js';

const now = Date.parse('2026-09-28T20:00:00Z');
const env = {
  GOOGLE_AUTH_CLIENT_ID: 'client.apps.googleusercontent.com',
  VIDEO_STORY_SESSION_SECRET: 'test-session-secret-at-least-32-chars',
  GOOGLE_WORKSPACE_DOMAIN: 'villagerpublishing.com',
};

function request(method, body, headers = {}) {
  const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]);
  Object.assign(req, { method, url: '/api/video-story-auth', headers });
  return req;
}

function response() {
  return { headers: {}, statusCode: 0, body: undefined, setHeader(key, value) { this.headers[key] = value; }, end(value) { this.body = value; } };
}

const verifiedEditor = () => ({
  sub: 'google-user-123', email: 'Editor@VillagerPublishing.com', email_verified: true,
  hd: 'villagerpublishing.com', name: 'Villager Editor', exp: Math.floor(now / 1_000) + 3_600,
});

test('auth health is honest when Google Workspace sign-in is not configured', async () => {
  const handler = createVideoStoryAuthHandler({ env: {} });
  const res = response();
  await handler(request('GET'), res);
  assert.equal(res.statusCode, 503);
  assert.deepEqual(JSON.parse(res.body), {
    enabled: false, workspace_domain: 'villagerpublishing.com', authenticated: false,
    reason: 'Google Workspace sign-in is not configured on this server.',
  });
});

test('a verified Villager Publishing credential creates an HttpOnly session', async () => {
  const handler = createVideoStoryAuthHandler({ env, verifier: verifiedEditor, clock: () => now });
  const login = response();
  await handler(request('POST', { credential: 'google-id-token' }, { 'content-type': 'application/json' }), login);
  assert.equal(login.statusCode, 200);
  assert.deepEqual(JSON.parse(login.body), { authenticated: true, user: { email: 'editor@villagerpublishing.com', name: 'Villager Editor' } });
  assert.match(login.headers['Set-Cookie'], /^cnp_video_editor=/);
  assert.match(login.headers['Set-Cookie'], /; HttpOnly; Path=\/; SameSite=Lax; Max-Age=3600$/);

  const cookie = login.headers['Set-Cookie'].split(';', 1)[0];
  const status = response();
  await handler(request('GET', undefined, { cookie }), status);
  assert.equal(status.statusCode, 200);
  assert.deepEqual(JSON.parse(status.body), {
    enabled: true, client_id: env.GOOGLE_AUTH_CLIENT_ID, workspace_domain: 'villagerpublishing.com', authenticated: true,
    user: { email: 'editor@villagerpublishing.com', name: 'Villager Editor' },
  });
});

test('credentials outside the Villager Publishing Workspace are rejected', async () => {
  const handler = createVideoStoryAuthHandler({
    env, clock: () => now,
    verifier: async () => ({ ...verifiedEditor(), email: 'editor@gmail.com', hd: 'gmail.com' }),
  });
  const res = response();
  await handler(request('POST', { credential: 'google-id-token' }, { 'content-type': 'application/json' }), res);
  assert.equal(res.statusCode, 403);
  assert.equal(res.headers['Set-Cookie'], undefined);
  assert.equal(JSON.parse(res.body).error, 'Use a verified @villagerpublishing.com Google Workspace account.');
});

test('sign out clears the editor session cookie', async () => {
  const handler = createVideoStoryAuthHandler({ env, clock: () => now });
  const res = response();
  await handler(request('DELETE'), res);
  assert.equal(res.statusCode, 200);
  assert.match(res.headers['Set-Cookie'], /^cnp_video_editor=; HttpOnly; Path=\/; SameSite=Lax; Max-Age=0$/);
});
