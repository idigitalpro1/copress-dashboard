import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const workflow = readFileSync(new URL('../.github/workflows/satcom.yml', import.meta.url), 'utf8');

test('SATCOM CI runs test-and-build and skips blocked 5280menu Vercel statuses', () => {
  assert.match(workflow, /npm test/);
  assert.match(workflow, /npm run build/);
  assert.match(workflow, /skip-blocked-5280menu-vercel/);
  assert.match(workflow, /statuses: write/);
  assert.match(workflow, /Vercel \\u2013 copress-dashboard/);
  assert.match(workflow, /Vercel \\u2013 copress-dashboard-x53b/);
  assert.match(workflow, /Vercel \\u2013 ricks-conews-press/);
});
