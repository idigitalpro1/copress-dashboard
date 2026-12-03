// Generates brand/nest/nest.css (CSS custom properties) from brand/nest/tokens.json, the
// token file of the "CoPress Dashboard Design System" artifact (the Nest design system).
// Usage: node scripts/build-nest-brand.mjs        (writes the file)
//        node scripts/build-nest-brand.mjs --check (exits 1 if the file is stale)
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const TOKENS = new URL('../brand/nest/tokens.json', import.meta.url);
const OUT = new URL('../brand/nest/nest.css', import.meta.url);

const fontVar = { serif: 'font-serif', sans: 'font-sans', mono: 'font-mono', public: 'font-public', georgia: 'font-georgia' };

export function renderNestCss(tokens) {
  const themes = tokens.color.themes.map(t => t.id);
  const [primary, ...others] = themes;
  const base = [];
  const themed = Object.fromEntries(others.map(id => [id, []]));

  for (const t of tokens.color.tokens) {
    if (typeof t.value === 'string') { base.push(`  --${t.name}: ${t.value};`); continue; }
    base.push(`  --${t.name}: ${t.value[primary]};`);
    for (const id of others) {
      if (t.value[id] && t.value[id] !== t.value[primary]) themed[id].push(`  --${t.name}: ${t.value[id]};`);
    }
  }
  for (const [key, family] of Object.entries(tokens.type.families)) {
    base.push(`  --${fontVar[key] || `font-${key}`}: ${family};`);
  }
  for (const fam of ['spacing', 'radius', 'shadow', 'layout']) {
    for (const t of tokens[fam]?.tokens || []) base.push(`  --${t.name}: ${t.value};`);
  }

  const out = [
    '/* CoPress Nest design tokens. GENERATED from brand/nest/tokens.json by',
    '   scripts/build-nest-brand.mjs: edit the tokens, then run `npm run brand:nest`.',
    `   Themes: ${themes.join(', ')} (first is the default). Fonts load from Google Fonts:`,
    '   Playfair Display, DM Sans and DM Mono. */',
    `:root, [data-theme="${primary}"] {`,
    '  color-scheme: dark;',
    ...base,
    '}',
  ];
  for (const id of others) {
    out.push(`[data-theme="${id}"] {`, '  color-scheme: light;', ...themed[id], '}');
  }
  return out.join('\n') + '\n';
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const css = renderNestCss(JSON.parse(readFileSync(TOKENS, 'utf8')));
  if (process.argv.includes('--check')) {
    const current = readFileSync(OUT, 'utf8');
    if (current !== css) { console.error('brand/nest/nest.css is stale: run npm run brand:nest'); process.exit(1); }
    console.log('brand/nest/nest.css is up to date.');
  } else {
    writeFileSync(OUT, css);
    console.log('Wrote brand/nest/nest.css from brand/nest/tokens.json.');
  }
}
