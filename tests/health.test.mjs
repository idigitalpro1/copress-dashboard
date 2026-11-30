import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { healthPayload, HEALTH_VERSION } from '../lib/health.js';
import handler from '../handlers/health.js';

test('health payload is cache-free and does not check upstream hosts', () => {
  const payload = healthPayload();
  assert.equal(payload.ok, true);
  assert.equal(payload.service, 'satcom-operations');
  assert.equal(payload.version, HEALTH_VERSION);
  assert.equal(payload.scope, 'public-read-only-context');
  assert.equal(payload.upstreamChecks, false);
  assert.equal(payload.runtime, 'vercel-next');
});

test('Node health handler and App Router health route share the same payload', () => {
  const res = { headers: {}, statusCode: 0, body: undefined, setHeader(k, v) { this.headers[k] = v; }, end(v) { this.body = v; } };
  handler({}, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['Cache-Control'], 'no-store');
  assert.deepEqual(JSON.parse(res.body), healthPayload());
  const route = readFileSync(new URL('../app/api/health/route.js', import.meta.url), 'utf8');
  assert.match(route, /healthPayload/);
  assert.match(route, /export function GET/);
});
