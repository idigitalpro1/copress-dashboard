import { cp, mkdir, rm } from 'node:fs/promises';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const dest = join(root, 'public');

const skip = new Set([
  'node_modules', '.git', '.next', 'public', 'api', 'handlers', 'lib', 'tests', 'pages', 'app',
  'scripts', 'packages', 'supabase', 'middleware.js', 'middleware.ts',
  'package.json', 'package-lock.json', 'package.json.md', 'next.config.mjs',
  'jsconfig.json', 'tsconfig.json', 'next-env.d.ts', 'vercel.json',
  'README.md', 'AGENTS.md', 'CLAUDE.md', 'CODEX.md',
  // Operator-only trees: Clerk-gated HTML is enough for the dashboard, but these
  // must not be copied as unauthenticated static files if the matcher is ever skipped.
  'briefings', 'showcase-prospects', 'newsletter-drafts',
]);

await rm(dest, { recursive: true, force: true });
await mkdir(dest, { recursive: true });

for (const name of readdirSync(root)) {
  if (skip.has(name) || name.startsWith('.')) continue;
  const from = join(root, name);
  const info = statSync(from);
  if (info.isFile() && !/\.(html|css|js|mjs|json|md|svg|png|jpg|jpeg|gif|webp|ico|txt|xml|webmanifest|vtt)$/i.test(name)) {
    continue;
  }
  await cp(from, join(dest, name), { recursive: true, dereference: true });
}

if (!existsSync(join(dest, 'index.html'))) {
  throw new Error('sync-public: index.html was not copied into public/');
}
console.log('Copied SATCOM static files into public/ for the Next.js build.');
