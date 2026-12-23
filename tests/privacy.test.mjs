import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { extname } from 'node:path';

const html = readFileSync(new URL('../privacy.html', import.meta.url), 'utf8');
const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));

test('privacy.html is a static SATCOM page with the Google API policy text', () => {
  assert.match(html, /<title>SATCOM Video Studio — Privacy Policy<\/title>/);
  assert.match(html, /Villager Publishing \/ Colorado News Press \(SATCOM\)/);
  assert.match(html, /internal, password-protected newsroom tool/);
  assert.match(html, /youtube\.upload/);
  assert.match(html, /youtube\.force-ssl/);
  assert.match(html, /AES-256-GCM/);
  assert.match(html, /do not sell, rent, or share/i);
  assert.match(html, /not used to train AI models/);
  assert.match(
    html,
    /SATCOM Video Studio's use of information received from Google APIs adheres to the <a href="https:\/\/developers\.google\.com\/terms\/api-services-user-data-policy">Google API Services User Data Policy<\/a>, including the Limited Use requirements\./,
  );
  assert.match(html, /href="https:\/\/www\.youtube\.com\/t\/terms"/);
  assert.match(html, /href="https:\/\/policies\.google\.com\/privacy"/);
  assert.match(html, /href="https:\/\/myaccount\.google\.com\/permissions"/);
  assert.match(html, /delete the stored tokens/);
  assert.match(html, /up to 1 year/);
  assert.match(html, /support@villagerpublishing\.com/);
  assert.match(html, /datetime="2026-09-30"/);
  assert.match(html, /href="\/codex\.css"/);
  assert.match(html, /name="viewport"/);
});

test('/privacy is a Next.js HTML rewrite; subscribe host stays on this project (LOCK-003)', () => {
  const nextCfg = readFileSync(new URL('../next.config.mjs', import.meta.url), 'utf8');
  assert.equal(vercel.framework, 'nextjs');
  assert.equal(vercel.rewrites, undefined);
  assert.equal(vercel.redirects[0].has[0].value, 'subscribe.thevillager.today');
  assert.equal(vercel.redirects[0].destination, '/subscribe-villager/');
  assert.match(nextCfg, /'privacy'/);
  assert.doesNotMatch(nextCfg, /codex\.conews\.press/);
  assert.equal(extname('/privacy.html'), '.html');
});
