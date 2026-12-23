import { test } from 'node:test';
import assert from 'node:assert/strict';
import { platformClientIp } from '../lib/request-ip.js';

test('platformClientIp prefers Vercel-set headers over a spoofed X-Forwarded-For hop', () => {
  assert.equal(platformClientIp({
    headers: {
      'x-forwarded-for': '1.2.3.4, 10.0.0.1',
      'x-vercel-forwarded-for': '198.51.100.20',
    },
    socket: { remoteAddress: '10.0.0.1' },
  }), '198.51.100.20');
  assert.equal(platformClientIp({
    headers: { 'x-forwarded-for': '1.2.3.4, 10.0.0.1' },
  }), '10.0.0.1');
  assert.equal(platformClientIp({
    headers: {},
    socket: { remoteAddress: '127.0.0.1' },
  }), '127.0.0.1');
});
