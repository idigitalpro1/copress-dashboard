import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { needsGate, isEmailAllowed, getAllowedEmails, safeRedirectPath, denialResponse, checkRequest, isClerkConfigured, MIDDLEWARE_MATCHER } from '../lib/clerk-gate.js';

test('operator pages are gated; public surfaces are not', () => {
  for (const p of ['/', '/index.html', '/apistore', '/apikeys', '/csv-manager', '/linear', '/newsletter', '/briefing', '/video/studio', '/api/whoami', '/codex', '/kanban', '/docs', '/network', '/learn', '/video', '/api/development-board', '/api/studio']) {
    assert.equal(needsGate('satcom.conews.press', p), true, p);
  }
  for (const p of ['/mcp', '/api/mcp', '/api/health', '/api/videos', '/video/embed', '/video/upload/abc', '/api/creator-upload', '/api/studio/youtube-callback', '/subscribe-villager/', '/sign-in', '/api/auth-config', '/video/submit']) {
    assert.equal(needsGate('satcom.conews.press', p), false, p);
  }
});

test('subscribe.thevillager.today only ungates the QR door (LOCK-003)', () => {
  assert.equal(needsGate('subscribe.thevillager.today', '/'), false);
  assert.equal(needsGate('subscribe.thevillager.today', '/subscribe-villager/'), false);
  for (const p of [
    '/index.html',
    '/data/wrc-billing-escalation-for-patrick.md',
    '/briefings/2026-10-21.txt',
    '/api/development-board',
    '/apistore',
  ]) {
    assert.equal(needsGate('subscribe.thevillager.today', p), true, p);
  }
});

test('middleware matcher is a Next.js catch-all excluding static assets', () => {
  assert.ok(Array.isArray(MIDDLEWARE_MATCHER) && MIDDLEWARE_MATCHER.length >= 1);
  assert.match(MIDDLEWARE_MATCHER[0], /_next/);
  assert.match(MIDDLEWARE_MATCHER[0], /css\|js/);
  assert.doesNotMatch(MIDDLEWARE_MATCHER[0], /txt\|md\|json/);
});

test('operator documents are gated, not skipped as static assets', async () => {
  const mw = readFileSync(new URL('../middleware.js', import.meta.url), 'utf8');
  const sync = readFileSync(new URL('../scripts/sync-public.mjs', import.meta.url), 'utf8');
  assert.match(mw, /woff2\?\|xml\|webmanifest/);
  assert.doesNotMatch(mw, /txt\|md\|json/);
  assert.match(sync, /'briefings'/);
  assert.match(sync, /'showcase-prospects'/);
  assert.match(sync, /'newsletter-drafts'/);
  assert.match(sync, /lstatSync/);
  assert.match(sync, /isSymbolicLink/);
  assert.match(sync, /dereference: false/);
  for (const p of [
    '/briefings/2026-10-21.txt',
    '/data/wrc-billing-escalation-for-patrick.md',
    '/showcase-prospects/showcase-leads.json',
  ]) {
    assert.equal(needsGate('satcom.conews.press', p), true, p);
    const unconfigured = denialResponse(
      { kind: 'unconfigured' },
      new Request('https://satcom.conews.press' + p),
    );
    assert.equal(unconfigured.status, 503, p);
    const signedOut = denialResponse(
      { kind: 'signed-out' },
      new Request('https://satcom.conews.press' + p),
    );
    assert.equal(signedOut.status, 302, p);
  }
});

test('allowlist: verified match only, case-insensitive, empty denies', () => {
  const list = getAllowedEmails({ ALLOWED_EMAILS: 'patrick@villagerpublishing.com, idigitalpro@gmail.com' });
  assert.equal(isEmailAllowed(['Patrick@VillagerPublishing.com'], list), true);
  assert.equal(isEmailAllowed(['x@example.com'], list), false);
  assert.equal(isEmailAllowed(['patrick@villagerpublishing.com'], new Set()), false);
});

test('redirects after sign-in stay on this site', () => {
  assert.equal(safeRedirectPath('/kanban?x=1'), '/kanban?x=1');
  assert.equal(safeRedirectPath('https://evil.example'), '/');
  assert.equal(safeRedirectPath('//evil.example'), '/');
});

test('fails closed without Clerk keys: pages 503, APIs 503', async () => {
  assert.equal(isClerkConfigured({}), false);
  const r = await checkRequest(new Request('https://satcom.conews.press/'), {});
  assert.equal(r.kind, 'unconfigured');
  assert.equal(denialResponse(r, new Request('https://satcom.conews.press/')).status, 503);
  assert.equal(denialResponse(r, new Request('https://satcom.conews.press/api/whoami')).status, 503);
});

test('signed out: page redirects to /sign-in, API gets 401', () => {
  const page = denialResponse({ kind: 'signed-out' }, new Request('https://satcom.conews.press/apistore'));
  assert.equal(page.status, 302);
  assert.equal(page.headers.get('location'), '/sign-in?redirect_url=%2Fapistore');
  assert.equal(denialResponse({ kind: 'signed-out' }, new Request('https://satcom.conews.press/api/whoami')).status, 401);
  assert.equal(denialResponse({ kind: 'forbidden' }, new Request('https://satcom.conews.press/api/whoami')).status, 403);
  assert.equal(denialResponse({ kind: 'ok' }, new Request('https://satcom.conews.press/')), null);
});
