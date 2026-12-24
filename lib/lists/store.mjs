// Private storage for saved lists: one SQLite file in a folder outside the app, on the host that runs SATCOM.
// Nothing here calls a network. The subscriber sheet stays the master: a row can carry a subscriber ID, nothing more.
import { chmodSync, closeSync, existsSync, mkdirSync, openSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { join, resolve } from 'node:path';
import {
  CHANNELS, CONTACT_FIELDS, ListError, checkMapping, checkRow, csvCell, identityKey, isDate, matchKeys,
  parseCsv, suggestMapping, suppressionKeys,
} from './rules.mjs';
import { ROLES } from './roles.mjs';

export const KINDS = ['business', 'resident'];
const PREVIEW_MS = 24 * 3600 * 1000;
const EXPORT_COLUMNS = {
  mail: ['full_name', 'business', 'address', 'city', 'state', 'zip'],
  human_call: ['full_name', 'business', 'title', 'phone', 'city', 'state'],
  email: ['full_name', 'business', 'email'],
};
const SCHEMA = `
CREATE TABLE IF NOT EXISTS lists (
  id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, kind TEXT NOT NULL CHECK (kind IN ('business','resident')),
  source TEXT NOT NULL, source_date TEXT NOT NULL, license TEXT NOT NULL, license_expires TEXT,
  uses TEXT NOT NULL, dnc_checked_on TEXT, status TEXT NOT NULL CHECK (status IN ('hold','active')), status_note TEXT NOT NULL,
  created_by TEXT NOT NULL, created_at TEXT NOT NULL, rev INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS imports (
  id TEXT PRIMARY KEY, list_id TEXT NOT NULL REFERENCES lists(id), file_name TEXT NOT NULL, sha256 TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('preview','applied','undone','discarded','expired')), base_rev INTEGER NOT NULL,
  counts TEXT NOT NULL, dropped TEXT NOT NULL, created_by TEXT NOT NULL, created_at TEXT NOT NULL, applied_at TEXT);
CREATE TABLE IF NOT EXISTS import_rows (
  import_id TEXT NOT NULL REFERENCES imports(id), line INTEGER NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('new','update','unchanged','duplicate','rejected')), reason TEXT NOT NULL,
  data TEXT, entry_id TEXT, opt_outs TEXT, other_lists TEXT, PRIMARY KEY (import_id, line));
CREATE TABLE IF NOT EXISTS entries (
  id TEXT PRIMARY KEY, list_id TEXT NOT NULL REFERENCES lists(id), ident TEXT NOT NULL, data TEXT NOT NULL,
  import_id TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, UNIQUE (list_id, ident));
CREATE TABLE IF NOT EXISTS entry_keys (entry_id TEXT NOT NULL, list_id TEXT NOT NULL, key TEXT NOT NULL, PRIMARY KEY (key, entry_id));
CREATE INDEX IF NOT EXISTS entry_keys_entry ON entry_keys (entry_id);
CREATE TABLE IF NOT EXISTS import_changes (import_id TEXT NOT NULL, entry_id TEXT NOT NULL, before TEXT, after TEXT NOT NULL, PRIMARY KEY (import_id, entry_id));
CREATE TABLE IF NOT EXISTS suppressions (channel TEXT NOT NULL, key TEXT NOT NULL, PRIMARY KEY (channel, key));
CREATE TABLE IF NOT EXISTS suppression_events (
  seq INTEGER PRIMARY KEY, at TEXT NOT NULL, actor TEXT NOT NULL, type TEXT NOT NULL CHECK (type IN ('opt_out','opt_in')),
  channel TEXT NOT NULL, key TEXT NOT NULL, evidence TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS members (email TEXT PRIMARY KEY, role TEXT NOT NULL, granted_by TEXT NOT NULL, granted_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS activity (
  seq INTEGER PRIMARY KEY, at TEXT NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, list_id TEXT, detail TEXT NOT NULL,
  prev TEXT NOT NULL, hash TEXT NOT NULL);
CREATE TRIGGER IF NOT EXISTS activity_no_update BEFORE UPDATE ON activity BEGIN SELECT RAISE(ABORT, 'activity is append-only'); END;
CREATE TRIGGER IF NOT EXISTS activity_no_delete BEFORE DELETE ON activity BEGIN SELECT RAISE(ABORT, 'activity is append-only'); END;
CREATE TRIGGER IF NOT EXISTS suppression_events_no_update BEFORE UPDATE ON suppression_events BEGIN SELECT RAISE(ABORT, 'opt-out history is append-only'); END;
CREATE TRIGGER IF NOT EXISTS suppression_events_no_delete BEFORE DELETE ON suppression_events BEGIN SELECT RAISE(ABORT, 'opt-out history is append-only'); END;
PRAGMA user_version = 1;`;

const sha = v => createHash('sha256').update(v).digest('hex');
const words = (v, name, min, max) => {
  const s = String(v ?? '').replace(/\s+/g, ' ').trim();
  if (s.length < min) throw new ListError(`Fill in the ${name}.`);
  if (s.length > max) throw new ListError(`The ${name} is too long.`);
  return s;
};

export function openListStore({ directory, appRoot = process.cwd(), now = () => new Date() }) {
  if (!directory || !String(directory).startsWith('/')) throw new ListError('Saved lists are not set up on this host.', 503);
  const root = resolve(directory), app = resolve(appRoot);
  if (root === app || root.startsWith(`${app}/`)) throw new ListError('List storage must be outside the application.', 503);
  const sqlite = process.getBuiltinModule?.('node:sqlite');
  if (!sqlite) throw new ListError('This host needs a newer Node 22 to keep saved lists.', 503);
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const file = join(root, 'lists.db');
  if (!existsSync(file)) closeSync(openSync(file, 'wx', 0o600));
  chmodSync(file, 0o600);
  const db = new sqlite.DatabaseSync(file);
  db.exec('PRAGMA busy_timeout = 4000; PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON; PRAGMA secure_delete = ON;');
  db.exec(SCHEMA);

  const cache = new Map();
  const q = sql => { let s = cache.get(sql); if (!s) cache.set(sql, s = db.prepare(sql)); return s; };
  const get = (sql, ...a) => q(sql).get(...a);
  const all = (sql, ...a) => q(sql).all(...a);
  const run = (sql, ...a) => q(sql).run(...a);
  const stamp = () => now().toISOString();
  const today = () => stamp().slice(0, 10);

  function tx(fn) {
    db.exec('BEGIN IMMEDIATE');
    try { const out = fn(); db.exec('COMMIT'); return out; }
    catch (e) { db.exec('ROLLBACK'); throw e; }
  }
  // The log holds ids, counts and field names. It never holds a name, address, phone or email from a list.
  function log(actor, action, listId, detail = {}) {
    const last = get('SELECT hash FROM activity ORDER BY seq DESC LIMIT 1');
    const row = [stamp(), actor, action, listId || null, JSON.stringify(detail), last ? last.hash : ''];
    run('INSERT INTO activity (at, actor, action, list_id, detail, prev, hash) VALUES (?,?,?,?,?,?,?)', ...row, sha(JSON.stringify(row)));
  }
  function verifyActivity() {
    let prev = '', n = 0;
    for (const r of q('SELECT * FROM activity ORDER BY seq').iterate()) {
      if (r.prev !== prev || r.hash !== sha(JSON.stringify([r.at, r.actor, r.action, r.list_id, r.detail, r.prev]))) return { ok: false, brokenAt: Number(r.seq) };
      prev = r.hash; n++;
    }
    return { ok: true, entries: n };
  }

  function listRow(id) {
    const l = get('SELECT * FROM lists WHERE id = ?', String(id || ''));
    if (!l) throw new ListError('That list was not found.', 404);
    return { ...l, uses: JSON.parse(l.uses) };
  }
  function importRow(id) {
    const i = get('SELECT * FROM imports WHERE id = ?', String(id || ''));
    if (!i) throw new ListError('That import was not found.', 404);
    return i;
  }
  const bump = id => run('UPDATE lists SET rev = rev + 1 WHERE id = ?', id);
  /** Everything that stops a list from being exported for one purpose. Empty means it can go. */
  function blocks(l, purpose) {
    const out = [];
    if (l.status !== 'active') out.push('the list is on hold');
    if (l.license_expires && l.license_expires < today()) out.push('its license has expired');
    if (purpose && !l.uses.includes(purpose)) out.push('this use is not allowed for the list');
    if (purpose === 'human_call' && l.kind === 'resident') {
      const age = l.dnc_checked_on ? (Date.parse(today()) - Date.parse(l.dnc_checked_on)) / 864e5 : Infinity;
      if (!(age >= 0 && age <= 31)) out.push('its Do Not Call check is missing or older than 31 days');
    }
    return out;
  }
  function describe(body) {
    const uses = [...new Set(Array.isArray(body.uses) ? body.uses : [])];
    if (!uses.length || uses.some(u => !CHANNELS.includes(u))) throw new ListError('Choose at least one allowed use: mail, human call or email.');
    const date = (v, name) => { if (!isDate(v)) throw new ListError(`Give the ${name} as a date like 2026-12-24.`); return v; };
    const source_date = date(body.source_date, 'source date');
    if (source_date > today()) throw new ListError('The source date is in the future.');
    if (!body.license_expires && body.license_never_expires !== true) throw new ListError('Give the date the license ends, or say that it has no end date.');
    const dnc = body.dnc_checked_on ? date(body.dnc_checked_on, 'Do Not Call check') : null;
    if (dnc && dnc > today()) throw new ListError('The Do Not Call check is in the future.');
    return { source: words(body.source, 'source', 3, 200), source_date, license: words(body.license, 'license or terms', 3, 300),
      license_expires: body.license_expires ? date(body.license_expires, 'license end') : null, uses, dnc };
  }
  function saveKeys(entryId, listId, data) {
    run('DELETE FROM entry_keys WHERE entry_id = ?', entryId);
    for (const k of matchKeys(data)) run('INSERT OR IGNORE INTO entry_keys (entry_id, list_id, key) VALUES (?,?,?)', entryId, listId, k);
  }
  function putEntry(id, listId, data, importId, actor) {
    run(`INSERT INTO entries (id, list_id, ident, data, import_id, updated_at, updated_by) VALUES (?,?,?,?,?,?,?)
      ON CONFLICT (id) DO UPDATE SET ident = excluded.ident, data = excluded.data, import_id = excluded.import_id, updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
    id, listId, identityKey(data), JSON.stringify(data), importId, stamp(), actor);
    saveKeys(id, listId, data);
  }
  function suppress(keys, channels, actor, evidence) {
    let added = 0;
    for (const channel of channels) for (const key of keys) {
      if (!run('INSERT OR IGNORE INTO suppressions (channel, key) VALUES (?,?)', channel, key).changes) continue;
      run('INSERT INTO suppression_events (at, actor, type, channel, key, evidence) VALUES (?,?,?,?,?,?)', stamp(), actor, 'opt_out', channel, key, evidence);
      added++;
    }
    return added;
  }
  const isSuppressed = (data, channel) => suppressionKeys(data).some(k => get('SELECT 1 x FROM suppressions WHERE channel = ? AND key = ?', channel, k));
  function expire() {
    const cutoff = new Date(now().getTime() - PREVIEW_MS).toISOString();
    if (!get("SELECT 1 x FROM imports WHERE status = 'preview' AND created_at < ?", cutoff)) return;
    tx(() => {
      run("DELETE FROM import_rows WHERE import_id IN (SELECT id FROM imports WHERE status = 'preview' AND created_at < ?)", cutoff);
      run("UPDATE imports SET status = 'expired' WHERE status = 'preview' AND created_at < ?", cutoff);
    });
  }

  const api = {
    verifyActivity,
    close: () => db.close(),
    /** Consistent copy of the live file, including writes that are still in the journal. */
    snapshot(path) { q('VACUUM INTO ?').run(path); chmodSync(path, 0o600); },
    memberRole: email => get('SELECT role FROM members WHERE email = ?', email)?.role || null,
    members: () => all('SELECT email, role, granted_by, granted_at FROM members ORDER BY email'),
    note: (actor, action, listId, detail) => tx(() => log(actor, action, listId, detail)),

    lists() {
      expire();
      return all(`SELECT l.*, (SELECT count(*) FROM entries e WHERE e.list_id = l.id) AS entries FROM lists l ORDER BY l.name`).map(l => {
        const row = { ...l, uses: JSON.parse(l.uses) };
        return { ...row, blocks: blocks(row, null),
          imports: all("SELECT id, file_name, status, counts, created_by, created_at, applied_at FROM imports WHERE list_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 10", l.id).map(i => ({ ...i, counts: JSON.parse(i.counts) })) };
      });
    },
    createList(body, actor) {
      const name = words(body.name, 'list name', 3, 80);
      if (!KINDS.includes(body.kind)) throw new ListError('Choose business or resident. Subscribers stay in the subscriber sheet.');
      const d = describe(body), id = randomUUID();
      return tx(() => {
        if (get('SELECT 1 x FROM lists WHERE name = ?', name)) throw new ListError('A list with that name already exists.', 409);
        run('INSERT INTO lists (id, name, kind, source, source_date, license, license_expires, uses, dnc_checked_on, status, status_note, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
          id, name, body.kind, d.source, d.source_date, d.license, d.license_expires, JSON.stringify(d.uses), d.dnc, 'hold', 'New list, not released yet', actor, stamp());
        log(actor, 'list created', id, { kind: body.kind, uses: d.uses });
        return { id };
      });
    },
    /** Any change to a list's source, license or uses puts it back on hold until it is released again. */
    updateList(id, body, actor) {
      return tx(() => {
        const l = listRow(id), d = describe(body);
        run("UPDATE lists SET source=?, source_date=?, license=?, license_expires=?, uses=?, dnc_checked_on=?, status='hold', status_note='Rules changed, not released yet', rev=rev+1 WHERE id=?",
          d.source, d.source_date, d.license, d.license_expires, JSON.stringify(d.uses), d.dnc, l.id);
        log(actor, 'list rules changed', l.id, { uses: d.uses, license_expires: d.license_expires });
        return { id: l.id };
      });
    },
    hold(id, reason, actor) {
      return tx(() => {
        const l = listRow(id), note = words(reason, 'reason', 3, 200);
        run("UPDATE lists SET status='hold', status_note=? WHERE id=?", note, l.id);
        log(actor, 'list put on hold', l.id);
        return { id: l.id };
      });
    },
    /** The person who created a list can't release it, except an owner, and the log says so. */
    release(id, confirm, access) {
      return tx(() => {
        const l = listRow(id), own = l.created_by === access.email;
        if (confirm !== 'RELEASE') throw new ListError('Type RELEASE to confirm.');
        if (own && !access.owner) throw new ListError('Someone other than the person who created this list has to release it.', 403);
        if (l.license_expires && l.license_expires < today()) throw new ListError('The license has expired, so this list stays on hold.', 409);
        run("UPDATE lists SET status='active', status_note=? WHERE id=?", 'Released', l.id);
        log(access.email, 'list released', l.id, { released_own_list: own });
        return { id: l.id };
      });
    },

    inspect(csv) {
      const { headers, rows } = parseCsv(csv);
      return { headers, rows: rows.length, mapping: suggestMapping(headers) };
    },
    /** Check a file against a list. Saves nothing to the list itself. */
    preview({ listId, fileName, csv, mapping }, actor) {
      expire();
      const file = parseCsv(csv), map = checkMapping(file.headers, mapping), id = randomUUID();
      const sha256 = sha(String(csv));
      return tx(() => {
        const l = listRow(listId);
        if (get("SELECT 1 x FROM imports WHERE list_id = ? AND sha256 = ? AND status = 'applied'", l.id, sha256)) throw new ListError('This exact file is already saved in this list.', 409);
        const counts = { rows: file.rows.length, new: 0, update: 0, unchanged: 0, duplicate: 0, rejected: 0, in_other_lists: 0, opted_out: 0 };
        const dropped = file.headers.filter(h => !map[h]);
        run('INSERT INTO imports (id, list_id, file_name, sha256, status, base_rev, counts, dropped, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
          id, l.id, words(fileName, 'file name', 1, 160).replace(/[\u0000-\u001f/\\]/g, '_'), sha256, 'preview', l.rev, '{}', JSON.stringify(dropped), actor, stamp());
        const seen = new Map();
        for (const { line, cells } of file.rows) {
          let outcome, reason = '', data = null, entryId = null, others = [], optOuts = [];
          const raw = {};
          file.headers.forEach((h, i) => { if (map[h]) raw[map[h]] = cells[i]; });
          const checked = checkRow(raw, l.kind);
          if (cells.length !== file.headers.length) checked.errors.unshift(`has ${cells.length} values, but the file has ${file.headers.length} columns`);
          data = checked.data; optOuts = checked.optOuts;
          const ident = identityKey(data);
          if (checked.errors.length) { outcome = 'rejected'; reason = [...new Set(checked.errors)].join('; '); }
          else if (seen.has(ident)) { outcome = 'duplicate'; reason = `same as line ${seen.get(ident)}`; }
          else {
            seen.set(ident, line);
            const keys = matchKeys(data);
            const names = new Set();
            for (const k of keys) for (const r of all('SELECT DISTINCT l.name FROM entry_keys k JOIN lists l ON l.id = k.list_id WHERE k.key = ? AND k.list_id <> ?', k, l.id)) names.add(r.name);
            others = [...names];
            const current = get('SELECT id, data FROM entries WHERE list_id = ? AND ident = ?', l.id, ident);
            if (!current) outcome = 'new';
            else {
              // A blank in the new file never wipes a value that is already saved.
              const before = JSON.parse(current.data);
              const merged = { ...before, ...Object.fromEntries(Object.entries(data).filter(([, v]) => v)) };
              // Email consent belongs to the address it was given for, so a new address starts without it.
              if (merged.email !== before.email && !data.consent_source) { delete merged.consent_source; delete merged.consent_date; }
              const changed = Object.keys({ ...before, ...merged }).filter(k => (merged[k] || '') !== (before[k] || ''));
              entryId = current.id; data = merged;
              outcome = changed.length ? 'update' : 'unchanged';
              reason = changed.length ? `changes ${changed.join(', ')}` : '';
            }
            if (others.length) counts.in_other_lists++;
          }
          if (optOuts.length || CHANNELS.some(c => isSuppressed(data, c))) counts.opted_out++;
          counts[outcome]++;
          run('INSERT INTO import_rows (import_id, line, outcome, reason, data, entry_id, opt_outs, other_lists) VALUES (?,?,?,?,?,?,?,?)',
            id, line, outcome, reason, JSON.stringify(data), entryId, JSON.stringify(optOuts), JSON.stringify(others));
        }
        run('UPDATE imports SET counts = ? WHERE id = ?', JSON.stringify(counts), id);
        log(actor, 'import checked', l.id, { import: id, counts });
        return { id, sha256, counts, dropped };
      });
    },
    importView(id, outcome, page = 0) {
      const i = importRow(id);
      const rows = i.status !== 'preview' ? [] : all(`SELECT line, outcome, reason, data, opt_outs, other_lists FROM import_rows WHERE import_id = ? AND (? = '' OR outcome = ?) ORDER BY line LIMIT 100 OFFSET ?`,
        i.id, outcome || '', outcome || '', page * 100).map(r => ({ ...r, data: JSON.parse(r.data), opt_outs: JSON.parse(r.opt_outs), other_lists: JSON.parse(r.other_lists) }));
      return { ...i, counts: JSON.parse(i.counts), dropped: JSON.parse(i.dropped), rows };
    },
    apply(id, { sha256, confirm }, actor) {
      expire();
      return tx(() => {
        const i = importRow(id), l = listRow(i.list_id);
        if (i.status !== 'preview') throw new ListError(`This import is ${i.status}, so it can't be saved. Check the file again.`, 409);
        if (confirm !== 'APPLY') throw new ListError('Type APPLY to confirm.');
        if (sha256 !== i.sha256) throw new ListError('This is not the file that was checked.', 409);
        if (l.rev !== i.base_rev) throw new ListError('The list changed after this file was checked. Check the file again.', 409);
        const counts = JSON.parse(i.counts);
        let optOuts = 0;
        for (const r of all('SELECT * FROM import_rows WHERE import_id = ? ORDER BY line', i.id)) {
          const data = JSON.parse(r.data), channels = JSON.parse(r.opt_outs);
          // Opt-outs count even on a row that was rejected or repeated.
          if (channels.length) optOuts += suppress(suppressionKeys(data), channels, actor, `import ${i.id} line ${r.line}`);
          if (r.outcome !== 'new' && r.outcome !== 'update') continue;
          const entryId = r.entry_id || randomUUID();
          const before = r.entry_id ? get('SELECT data, import_id FROM entries WHERE id = ?', entryId) : null;
          putEntry(entryId, l.id, data, i.id, actor);
          run('INSERT INTO import_changes (import_id, entry_id, before, after) VALUES (?,?,?,?)', i.id, entryId, before ? JSON.stringify(before) : null, sha(JSON.stringify(data)));
        }
        run('DELETE FROM import_rows WHERE import_id = ?', i.id);
        run("UPDATE imports SET status='applied', applied_at=? WHERE id=?", stamp(), i.id);
        bump(l.id);
        log(actor, 'import saved', l.id, { import: i.id, sha256: i.sha256, counts, opt_outs_recorded: optOuts });
        return { id: i.id, counts, optOuts };
      });
    },
    discard(id, actor) {
      return tx(() => {
        const i = importRow(id);
        if (i.status !== 'preview') throw new ListError('Only a checked file that is not saved yet can be discarded.', 409);
        run('DELETE FROM import_rows WHERE import_id = ?', i.id);
        run("UPDATE imports SET status='discarded' WHERE id=?", i.id);
        log(actor, 'import discarded', i.list_id, { import: i.id });
        return { id: i.id };
      });
    },
    /** Puts the list back as it was before its latest import. Opt-outs stay, whatever is undone. */
    undo(id, { confirm, dropEdits }, actor) {
      return tx(() => {
        const i = importRow(id);
        if (i.status !== 'applied') throw new ListError('Only a saved import can be undone.', 409);
        const latest = get("SELECT id FROM imports WHERE list_id = ? AND status = 'applied' ORDER BY applied_at DESC, rowid DESC LIMIT 1", i.list_id);
        if (latest.id !== i.id) throw new ListError('Undo the newer import on this list first.', 409);
        if (confirm !== 'UNDO') throw new ListError('Type UNDO to confirm.');
        const changes = all('SELECT * FROM import_changes WHERE import_id = ?', i.id);
        const edited = changes.filter(c => sha(get('SELECT data FROM entries WHERE id = ?', c.entry_id).data) !== c.after).length;
        if (edited && dropEdits !== true) throw new ListError(`${edited} of these rows were edited by hand since. Undoing drops those edits, so confirm that too.`, 409);
        let removed = 0, restored = 0;
        // Remove first, so a restored row can take back its old identity.
        for (const c of changes) if (!c.before) {
          run('DELETE FROM entry_keys WHERE entry_id = ?', c.entry_id); run('DELETE FROM entries WHERE id = ?', c.entry_id); removed++;
        }
        for (const c of changes) if (c.before) {
          const b = JSON.parse(c.before);
          putEntry(c.entry_id, i.list_id, JSON.parse(b.data), b.import_id, actor); restored++;
        }
        run('DELETE FROM import_changes WHERE import_id = ?', i.id);
        run("UPDATE imports SET status='undone' WHERE id=?", i.id);
        bump(i.list_id);
        log(actor, 'import undone', i.list_id, { import: i.id, removed, restored, edits_dropped: edited });
        return { removed, restored, editsDropped: edited };
      });
    },

    search({ listId, term = '', page = 0 }) {
      const like = `%${String(term).trim().slice(0, 80).replace(/[\\%_]/g, '\\$&')}%`;
      const where = `(? = '' OR e.list_id = ?) AND EXISTS (SELECT 1 FROM json_each(e.data) j WHERE j.value LIKE ? ESCAPE '\\')`;
      const id = listId ? listRow(listId).id : '';
      return {
        total: Number(get(`SELECT count(*) n FROM entries e WHERE ${where}`, id, id, like).n),
        rows: all(`SELECT e.id, e.list_id, l.name AS list, e.data, e.updated_at FROM entries e JOIN lists l ON l.id = e.list_id WHERE ${where} ORDER BY e.rowid LIMIT 100 OFFSET ?`, id, id, like, page * 100).map(r => {
          const data = JSON.parse(r.data);
          return { ...r, data, optedOut: CHANNELS.filter(c => isSuppressed(data, c)),
            alsoIn: all('SELECT DISTINCT l.name FROM entry_keys a JOIN entry_keys b ON b.key = a.key AND b.list_id <> a.list_id JOIN lists l ON l.id = b.list_id WHERE a.entry_id = ?', r.id).map(x => x.name) };
        }),
      };
    },
    editEntry(id, patch, actor) {
      return tx(() => {
        const e = get('SELECT * FROM entries WHERE id = ?', String(id || ''));
        if (!e) throw new ListError('That row was not found.', 404);
        const before = JSON.parse(e.data), l = listRow(e.list_id);
        if (before.sub_id) throw new ListError('This contact is a subscriber. Change the record in the subscriber sheet.', 409);
        const fields = Object.keys(patch || {});
        if (!fields.length || fields.some(f => !CONTACT_FIELDS.includes(f))) throw new ListError('Only contact fields can be edited.');
        const consent = before.consent_source ? { email_consent: 'yes' } : {};
        const { data, errors } = checkRow({ ...before, ...consent, ...patch }, l.kind);
        if (errors.length) throw new ListError(`Not saved: ${errors.join('; ')}.`);
        // Consent belongs to the address it was given for.
        if (data.email !== before.email) { delete data.consent_source; delete data.consent_date; }
        const clash = get('SELECT id FROM entries WHERE list_id = ? AND ident = ? AND id <> ?', l.id, identityKey(data), e.id);
        if (clash) throw new ListError('Another row in this list is already that contact.', 409);
        // A corrected phone or address must not shake off an opt-out.
        const carried = CHANNELS.filter(c => isSuppressed(before, c));
        if (carried.length) suppress(suppressionKeys(data), carried, actor, `carried over on edit of ${e.id}`);
        putEntry(e.id, l.id, data, e.import_id, actor);
        bump(l.id);
        log(actor, 'row edited', l.id, { entry: e.id, fields: CONTACT_FIELDS.filter(f => data[f] !== before[f]) });
        return { id: e.id };
      });
    },
    optOut(id, channels, evidence, actor) {
      return tx(() => {
        const e = get('SELECT * FROM entries WHERE id = ?', String(id || ''));
        if (!e) throw new ListError('That row was not found.', 404);
        const set = [...new Set(Array.isArray(channels) ? channels : [])];
        if (!set.length || set.some(c => !CHANNELS.includes(c))) throw new ListError('Choose what this person opted out of.');
        suppress(suppressionKeys(JSON.parse(e.data)), set, actor, words(evidence, 'note on how they asked', 3, 300));
        log(actor, 'opt-out recorded', e.list_id, { entry: e.id, channels: set });
        return { id: e.id };
      });
    },
    optIn(id, channel, evidence, actor) {
      return tx(() => {
        const e = get('SELECT * FROM entries WHERE id = ?', String(id || ''));
        if (!e) throw new ListError('That row was not found.', 404);
        if (!CHANNELS.includes(channel)) throw new ListError('Choose one channel.');
        const proof = words(evidence, 'proof that they asked to hear from you again', 10, 300);
        for (const key of suppressionKeys(JSON.parse(e.data))) {
          if (!run('DELETE FROM suppressions WHERE channel = ? AND key = ?', channel, key).changes) continue;
          run('INSERT INTO suppression_events (at, actor, type, channel, key, evidence) VALUES (?,?,?,?,?,?)', stamp(), actor, 'opt_in', channel, key, proof);
        }
        log(actor, 'opt-out lifted with proof', e.list_id, { entry: e.id, channel });
        return { id: e.id };
      });
    },

    /** One purpose at a time. dryRun gives the counts only. */
    export({ listIds, purpose, reason, confirm, dryRun }, actor) {
      if (!CHANNELS.includes(purpose)) throw new ListError('Choose one use: mail, human call or email.');
      const ids = [...new Set(Array.isArray(listIds) ? listIds : [])];
      if (!ids.length || ids.length > 20) throw new ListError('Choose between 1 and 20 lists.');
      return tx(() => {
        const lists = ids.map(listRow);
        const stopped = lists.map(l => ({ l, why: blocks(l, purpose) })).filter(x => x.why.length);
        if (stopped.length) {
          const message = stopped.map(({ l, why }) => `${l.name}: ${why.join(', ')}`).join('. ');
          throw new ListError(`Export stopped. ${message}.`, 409);
        }
        const skipped = { opted_out: 0, missing_contact: 0, no_email_consent: 0, repeated: 0 };
        const seen = new Set(), out = [];
        for (const l of lists) for (const e of all('SELECT data FROM entries WHERE list_id = ? ORDER BY rowid', l.id)) {
          const d = JSON.parse(e.data);
          if (isSuppressed(d, purpose)) { skipped.opted_out++; continue; }
          if (!(purpose === 'mail' ? d.address : purpose === 'email' ? d.email : d.phone)) { skipped.missing_contact++; continue; }
          if (purpose === 'email' && !(d.consent_source && d.consent_date)) { skipped.no_email_consent++; continue; }
          const keys = matchKeys(d);
          if (keys.some(k => seen.has(k))) { skipped.repeated++; continue; }
          keys.forEach(k => seen.add(k));
          out.push([...EXPORT_COLUMNS[purpose].map(f => d[f] || ''), l.name]);
        }
        if (dryRun === true) return { count: out.length, skipped };
        const why = words(reason, 'reason for this export', 10, 300);
        if (confirm !== 'EXPORT') throw new ListError('Type EXPORT to confirm.');
        if (!out.length) throw new ListError('No row can be used for this, so there is nothing to export.', 409);
        const csv = [[...EXPORT_COLUMNS[purpose], 'list'], ...out].map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
        for (const l of lists) log(actor, 'list exported', l.id, { purpose, reason: why, rows: out.length, skipped, sha256: sha(csv) });
        return { count: out.length, skipped, csv };
      });
    },

    activity({ before = 0 } = {}) {
      return all('SELECT a.seq, a.at, a.actor, a.action, l.name AS list, a.detail FROM activity a LEFT JOIN lists l ON l.id = a.list_id WHERE (? = 0 OR a.seq < ?) ORDER BY a.seq DESC LIMIT 100', before, before)
        .map(r => ({ ...r, detail: JSON.parse(r.detail) }));
    },
    grant(email, role, actor) {
      const id = String(email || '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(id)) throw new ListError('Give a full email address.');
      if (!Object.hasOwn(ROLES, role || '')) throw new ListError('Choose a role.');
      if (id === actor) throw new ListError("You can't change your own role.", 403);
      return tx(() => {
        run('INSERT INTO members (email, role, granted_by, granted_at) VALUES (?,?,?,?) ON CONFLICT (email) DO UPDATE SET role=excluded.role, granted_by=excluded.granted_by, granted_at=excluded.granted_at', id, role, actor, stamp());
        log(actor, 'access granted', null, { email: id, role });
        return { email: id, role };
      });
    },
    revoke(email, actor) {
      const id = String(email || '').trim().toLowerCase();
      if (id === actor) throw new ListError("You can't change your own role.", 403);
      return tx(() => {
        if (!run('DELETE FROM members WHERE email = ?', id).changes) throw new ListError('That person has no role here.', 404);
        log(actor, 'access removed', null, { email: id });
        return { email: id };
      });
    },
  };
  return api;
}
