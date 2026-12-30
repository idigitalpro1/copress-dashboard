// Safe copy of the saved-lists file while SATCOM is running.
// Usage: SATCOM_LISTS_DIR=/path node scripts/lists-snapshot.mjs /encrypted/backup/lists-2026-12-24.db
// The copy holds real contacts, so write it only to an encrypted disk. Prints counts, never rows.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { openListStore } from '../lib/lists/store.mjs';

const dest = process.argv[2];
if (!dest || !dest.startsWith('/') || existsSync(dest)) { console.error('Give a full path to a file that does not exist yet.'); process.exit(1); }
const store = openListStore({ directory: process.env.SATCOM_LISTS_DIR });
store.snapshot(dest);
store.close();
const copy = new DatabaseSync(dest, { readOnly: true });
const check = copy.prepare('PRAGMA integrity_check').get().integrity_check;
const n = t => Number(copy.prepare(`SELECT count(*) n FROM ${t}`).get().n);
console.log(JSON.stringify({ check, lists: n('lists'), rows: n('entries'), opt_outs: n('suppressions'), activity: n('activity'), sha256: createHash('sha256').update(readFileSync(dest)).digest('hex') }));
copy.close();
process.exit(check === 'ok' ? 0 : 1);
