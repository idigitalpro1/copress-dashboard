import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bridgePath, createHermesHandler } from '../lib/hermes-proxy.js';

function response() {
  return {
    statusCode: 200, headers: {}, body: '',
    setHeader(key, value) { this.headers[key.toLowerCase()] = value; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = JSON.stringify(body); return this; },
    end(body) { this.body = body; return this; },
  };
}

test('proxy only admits the reviewed Hermes routes and job IDs', () => {
  assert.equal(bridgePath(['crew', 'run'], 'POST'), '/crew/run');
  assert.equal(bridgePath(['crew', 'status', 'job_1'], 'GET'), '/crew/status/job_1');
  assert.equal(bridgePath(['ops', 'call'], 'POST'), null);
  assert.equal(bridgePath(['crew', 'result', '../health'], 'GET'), null);
});

test('authorization and server credential both fail closed before contacting bridge', async () => {
  let calls = 0;
  const fetcher = async () => { calls++; throw new Error('unexpected'); };
  const req = { method: 'POST', query: { path: ['crew', 'run'] }, body: { topic: 'Preview' } };
  const denied = response();
  await createHermesHandler({ authorize: async () => false, fetcher, env: { HERMES_BRIDGE_TOKEN: 'test-token' } })(req, denied);
  assert.equal(calls, 0);
  const missing = response();
  await createHermesHandler({ authorize: async () => true, fetcher, env: {} })(req, missing);
  assert.equal(missing.statusCode, 503);
  assert.equal(calls, 0);
});

test('proxy sends token upstream only and preserves upstream status', async () => {
  let upstream;
  const handler = createHermesHandler({
    authorize: async () => true,
    env: { HERMES_BRIDGE_TOKEN: 'test-token', HERMES_BRIDGE_URL: 'http://127.0.0.1:8793' },
    fetcher: async (url, init) => {
      upstream = { url, init };
      return { status: 429, headers: new Headers({ 'content-type': 'application/json' }), text: async () => '{"detail":"crew capacity reached"}' };
    },
  });
  const res = response();
  await handler({ method: 'POST', query: { path: ['crew', 'run'] }, body: { topic: 'Preview' } }, res);
  assert.equal(upstream.url, 'http://127.0.0.1:8793/crew/run');
  assert.equal(upstream.init.headers.Authorization, 'Bearer test-token');
  assert.equal(res.statusCode, 429);
  assert.ok(!res.body.includes('test-token'));
});
