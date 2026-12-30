import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { renderNestCss } from '../scripts/build-nest-brand.mjs';

// Nest: the CoPress Dashboard Design System, applied to the copress.news (SATCOM) pages.
const read = p => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const tokens = JSON.parse(read('brand/nest/tokens.json'));

const DARK = ['index.html', 'network.html', 'learn.html', 'briefing.html', 'csv-manager.html', 'portfolio.html',
  'co-sportsbook-bonuses.html', 'computer-aperture-amd.html', 'sign-in.html', 'showcase-prospects/index.html',
  'copress-satcom-campaign-kit/index.html', 'video/studio.html', 'video/desk.html'];
const PAPER = ['linear.html', 'newsletter.html', 'kanban.html', 'privacy.html', 'codex.html'];

test('nest.css is generated from the design system tokens and covers the components', () => {
  assert.equal(read('brand/nest/nest.css'), renderNestCss(tokens), 'run npm run brand:nest');
  const css = read('brand/nest/nest.css');
  const defined = new Set([...css.matchAll(/--([a-z0-9-]+):/g)].map(m => m[1]));
  for (const [, v] of read('brand/nest/components.css').matchAll(/var\(--([a-z0-9-]+)/g)) {
    if (v !== 'card-color') assert.ok(defined.has(v), `components.css uses --${v}, missing from nest.css`);
  }
  for (const f of ['favicon.svg', 'favicon-32.png', 'apple-touch-icon.png', 'icon-512.png']) {
    assert.ok(existsSync(new URL(`../brand/nest/${f}`, import.meta.url)), f);
  }
});

test('every Nest page carries the icon and its theme color', () => {
  for (const [pages, color] of [[DARK, '#070c14'], [PAPER, '#f4f2ed']]) {
    for (const p of pages) {
      const html = read(p);
      assert.match(html, /<link rel="icon" href="\/brand\/nest\/favicon\.svg" type="image\/svg\+xml">/, p);
      assert.match(html, /<link rel="apple-touch-icon" href="\/brand\/nest\/apple-touch-icon\.png">/, p);
      assert.ok(html.includes(`<meta name="theme-color" content="${color}">`), `${p} theme-color ${color}`);
    }
  }
});

test('restyled pages use the Nest families and accent, not the old ones', () => {
  for (const p of ['learn.html', 'network.html', 'briefing.html', 'showcase-prospects/index.html', 'sign-in.html']) {
    const html = read(p);
    for (const old of ['Space Grotesk', 'Space+Grotesk', 'JetBrains', 'Cormorant', 'Libre Baskerville', 'Libre+Baskerville', 'Inter,']) {
      assert.ok(!html.includes(old), `${p} still uses ${old}`);
    }
    for (const oldGold of ['#f5c842', '#c8a43a', '#d8aa4c']) assert.ok(!html.toLowerCase().includes(oldGold), `${p} still uses ${oldGold}`);
    assert.match(html, /DM Sans|DM\+Sans|\/brand\/nest\/nest\.css/, `${p} loads DM Sans`);
  }
  assert.ok(!read('network.html').includes('.site-pill{\n  border:1px solid var(--border);\n  background:rgba(255,255,255,.04)'), 'site-pill needs an opaque ground for contrast');
});
