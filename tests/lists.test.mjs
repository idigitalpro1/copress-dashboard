// Saved lists in CSV Manager. Every person, business, phone and address here is made up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { DatabaseSync } from 'node:sqlite';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkRow, csvCell, parseCsv, suggestMapping } from '../lib/lists/rules.mjs';
import { createListsHandler } from '../lib/lists/http.mjs';

const OWNER = 'owner@example.com', ADMIN = 'admin@example.com', STAFF = 'staff@example.com', REVIEWER = 'reviewer@example.com';
const HOST = 'satcom.example.test';
const HEAD = 'Business Name,Address,City,State,Zip,Phone,Email';
const ROWS = [
  'Pretend Pickaxe Cafe,1 Sample Street,Testville,CO,80000,303-555-0101,hello@pickaxe.example',
  'Imaginary Ore Books,2 Sample Street,Testville,CO,80000,303-555-0102,',
  'Make Believe Motors,3 Sample Street,Testville,CO,80000,303-555-0103,cars@motors.example',
];
const BASE = { kind: 'business', source: 'Made-up test file', source_date: '2026-12-01', license: 'Test data, free to use', license_never_expires: true, uses: ['mail', 'human_call', 'email'] };

function host(options = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'lists-'));
  const clock = { at: new Date('2026-12-24T10:00:00Z') };
  let who = OWNER;
  const guard = async (req, res) => {
    if (who) return { kind: 'ok', userId: 'u', email: who };
    res.statusCode = 401; res.end('{"error":"Unauthorized"}'); return null;
  };
  const handler = createListsHandler({ guard, now: () => clock.at, env: { SATCOM_LISTS_DIR: directory, SATCOM_LISTS_OWNERS: OWNER, ...options.env } });
  async function call(method, url, body, headers = {}) {
    const req = Readable.from(body === undefined ? [] : [Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))]);
    Object.assign(req, { method, url, headers: { host: HOST, 'x-forwarded-proto': 'https', origin: `https://${HOST}`, 'x-satcom-lists': '1', 'content-type': 'application/json', ...headers } });
    const out = { headers: {} };
    const res = { statusCode: 200, setHeader: (k, v) => { out.headers[k.toLowerCase()] = v; }, end: b => { out.text = b; } };
    await handler(req, res);
    return { status: res.statusCode, headers: out.headers, body: JSON.parse(out.text) };
  }
  const h = {
    directory, clock, as: email => { who = email; return h; }, call,
    get: q => call('GET', `/api/lists${q || ''}`),
    post: (action, body = {}, headers) => call('POST', '/api/lists', { action, ...body }, headers),
    async ok(action, body) { const r = await h.post(action, body); assert.equal(r.status, 200, `${action}: ${r.body.error}`); return r.body; },
    async list(extra = {}) { return (await h.ok('createList', { ...BASE, name: `List ${Math.random()}`, ...extra })).id; },
    async check(listId, rows, head = HEAD) {
      const csv = [head, ...rows].join('\n');
      return { csv, ...(await h.ok('preview', { listId, fileName: 'made-up.csv', csv, mapping: suggestMapping(head.split(',')) })) };
    },
    async load(listId, rows, head) { const p = await h.check(listId, rows, head); await h.ok('apply', { importId: p.id, sha256: p.sha256, confirm: 'APPLY' }); return p; },
    async rows(listId, term = '') { return (await h.get(`?view=search&list=${listId}&q=${encodeURIComponent(term)}`)).body.rows; },
  };
  return h;
}

test('no sign-in: nothing is read, and the guard answers', async () => {
  const h = host().as(null);
  for (const r of [await h.get(), await h.get('?view=search'), await h.get('?view=activity'), await h.post('createList', BASE), await h.post('export')]) assert.equal(r.status, 401);
});

test('signed in without a role: refused everywhere, and the refusal is logged', async () => {
  const h = host().as('visitor@example.com');
  assert.equal((await h.get()).status, 403);
  for (const v of ['search', 'activity', 'members', 'import']) assert.equal((await h.get(`?view=${v}`)).status, 403);
  for (const a of ['createList', 'preview', 'apply', 'undo', 'editEntry', 'export', 'grant', 'release']) assert.equal((await h.post(a)).status, 403);
  const log = (await h.as(OWNER).get('?view=activity')).body;
  assert.ok(log.rows.some(r => r.action === 'refused' && r.actor === 'visitor@example.com' && r.detail.action === 'export'));
  assert.equal((await host().as('').get()).status, 401);
});

test('each role can do only its own work', async () => {
  const h = host();
  const listId = await h.list();
  await h.load(listId, ROWS);
  for (const [email, role] of [[ADMIN, 'list_admin'], [STAFF, 'operator'], [REVIEWER, 'compliance_reviewer'], ['guardian@example.com', 'release_guardian']]) await h.ok('grant', { email, role });
  h.as(STAFF);
  assert.equal((await h.get(`?view=search&list=${listId}`)).status, 200);
  for (const a of ['createList', 'inspect', 'preview', 'apply', 'undo', 'export', 'release', 'optIn', 'grant', 'revoke']) assert.equal((await h.post(a)).status, 403, a);
  assert.equal((await h.get('?view=activity')).status, 403);
  h.as(REVIEWER);
  for (const a of ['preview', 'export', 'editEntry', 'grant']) assert.equal((await h.post(a)).status, 403, a);
  assert.equal((await h.get('?view=activity')).status, 200);
  h.as('guardian@example.com');
  assert.equal((await h.get('?view=search')).status, 403);
  assert.deepEqual((await h.get()).body.lists, []);
  h.as(ADMIN);
  assert.equal((await h.post('grant', { email: ADMIN, role: 'compliance_reviewer' })).status, 403);
  await h.as(OWNER).ok('revoke', { email: STAFF });
  assert.equal((await h.as(STAFF).get()).status, 403);
});

test('an owner comes only from the host settings', async () => {
  const h = host({ env: { SATCOM_LISTS_OWNERS: '' } });
  assert.equal((await h.get()).status, 403);
  assert.equal((await host().post('grant', { email: 'x@example.com', role: 'owner' })).status, 400);
  assert.equal((await host().post('grant', { email: 'x@example.com', role: 'constructor' })).status, 400);
});

test('a request from another site, or an unknown action, is refused', async () => {
  const h = host();
  assert.equal((await h.post('createList', BASE, { origin: 'https://elsewhere.example' })).status, 403);
  assert.equal((await h.post('createList', BASE, { 'x-satcom-lists': '' })).status, 403);
  assert.equal((await h.post('toString')).status, 404);
  assert.equal((await h.get('?view=constructor')).status, 404);
  assert.equal((await h.call('DELETE', '/api/lists')).status, 405);
  assert.equal((await h.call('POST', '/api/lists', '[]')).status, 400);
});

test('it refuses to run in the cloud, without a folder, or with a folder inside the app', async () => {
  assert.equal((await host({ env: { VERCEL: '1' } }).get()).status, 503);
  assert.equal((await host({ env: { SATCOM_LISTS_DIR: '' } }).get()).status, 503);
  assert.equal((await host({ env: { SATCOM_LISTS_DIR: join(process.cwd(), 'data/lists') } }).get()).status, 503);
});

test('a checked file changes nothing until it is applied, and broken rows never get in', async () => {
  const h = host();
  const listId = await h.list();
  const p = await h.check(listId, [
    ROWS[0], ROWS[0], ',4 Sample Street,Testville,CO,80000,303-555-0104,', 'No Zip LLC,5 Sample Street,Testville,CO,,303-555-0105,',
    'Bad Phone LLC,,,,,12345,', 'Bad Email LLC,,,,,,not-an-email', 'Bad State LLC,6 Sample Street,Testville,Colorado,80000,,', 'Nothing To Reach LLC,,,,,,',
    'Too Many LLC,7 Sample Street,Testville,CO,80000,,,extra', 'Secret LLC 078-05-1120,8 Sample Street,Testville,CO,80000,,',
  ]);
  assert.deepEqual([p.counts.new, p.counts.duplicate, p.counts.rejected], [1, 1, 8]);
  assert.equal((await h.rows(listId)).length, 0);
  const view = (await h.get(`?view=import&id=${p.id}&outcome=rejected`)).body.rows;
  assert.equal(view.length, 8);
  assert.ok(view.every(r => r.reason && r.line > 1));
  assert.equal((await h.post('apply', { importId: p.id, sha256: p.sha256 })).status, 400);
  assert.equal((await h.post('apply', { importId: p.id, sha256: 'other', confirm: 'APPLY' })).status, 409);
  await h.ok('apply', { importId: p.id, sha256: p.sha256, confirm: 'APPLY' });
  assert.equal((await h.rows(listId)).length, 1);
  assert.equal((await h.post('apply', { importId: p.id, sha256: p.sha256, confirm: 'APPLY' })).status, 409);
  assert.equal((await h.post('preview', { listId, fileName: 'again.csv', csv: p.csv, mapping: suggestMapping(HEAD.split(',')) })).status, 409);
});

test('a broken file is stopped whole', () => {
  for (const bad of ['', 'Name', 'Name,Name\na,b', 'Name,\na,b', 'Name\n"open', 'Name\n"a"b', 'Name\na"b"', 'Name\na\u0000']) assert.throws(() => parseCsv(bad));
  assert.deepEqual(parseCsv('\uFEFFName,Note\r\n"A, ""B""","x\ny"\r\n').rows[0].cells, ['A, "B"', 'x\ny']);
});

test('a stale or old check cannot be applied', async () => {
  const h = host();
  const listId = await h.list();
  const first = await h.check(listId, [ROWS[0]]), second = await h.check(listId, [ROWS[1]]);
  await h.ok('apply', { importId: first.id, sha256: first.sha256, confirm: 'APPLY' });
  assert.equal((await h.post('apply', { importId: second.id, sha256: second.sha256, confirm: 'APPLY' })).status, 409);
  const third = await h.check(listId, [ROWS[2]]);
  h.clock.at = new Date('2026-12-25T10:00:01Z');
  assert.equal((await h.post('apply', { importId: third.id, sha256: third.sha256, confirm: 'APPLY' })).status, 409);
  const db = new DatabaseSync(join(h.directory, 'lists.db'));
  assert.equal(Number(db.prepare("SELECT count(*) n FROM import_rows WHERE import_id = ?").get(third.id).n), 0);
});

test('the same contact in two lists is flagged and exported once, never merged', async () => {
  const h = host();
  const a = await h.list(), b = await h.list();
  await h.load(a, ROWS);
  const p = await h.load(b, ['The Pretend Pickaxe Cafe Inc.,1 Sample St.,Testville,CO,80000,,', 'Only In B,9 Sample Street,Testville,CO,80000,,']);
  assert.equal(p.counts.in_other_lists, 1);
  assert.equal((await h.rows(b, 'Pickaxe'))[0].alsoIn.length, 1);
  assert.equal((await h.rows(a)).length + (await h.rows(b)).length, 5);
  for (const listId of [a, b]) await h.ok('release', { listId, confirm: 'RELEASE' });
  const out = await h.ok('export', { listIds: [a, b], purpose: 'mail', dryRun: true });
  assert.deepEqual([out.count, out.skipped.repeated], [4, 1]);
});

test('an update keeps saved values a new file leaves blank, and undo puts everything back', async () => {
  const h = host();
  const listId = await h.list();
  await h.load(listId, ROWS);
  const before = (await h.rows(listId)).map(r => r.data);
  const p = await h.load(listId, ['Pretend Pickaxe Cafe,1 Sample Street,Testville,CO,80000,303-555-0199,', 'Brand New Shop,10 Sample Street,Testville,CO,80000,,', ROWS[1]]);
  assert.deepEqual([p.counts.update, p.counts.new, p.counts.unchanged], [1, 1, 1]);
  const cafe = (await h.rows(listId, 'Pickaxe'))[0];
  assert.deepEqual([cafe.data.phone, cafe.data.email], ['+13035550199', 'hello@pickaxe.example']);
  const first = (await h.get()).body.lists[0].imports.at(-1);
  assert.equal((await h.post('undo', { importId: first.id, confirm: 'UNDO' })).status, 409, 'newest first');
  assert.equal((await h.post('undo', { importId: p.id })).status, 400);
  await h.ok('editEntry', { entryId: cafe.id, patch: { title: 'Owner' } });
  assert.equal((await h.post('undo', { importId: p.id, confirm: 'UNDO' })).status, 409, 'hand edits need a second yes');
  assert.deepEqual(await h.ok('undo', { importId: p.id, confirm: 'UNDO', dropEdits: true }), { removed: 1, restored: 1, editsDropped: 1 });
  assert.deepEqual((await h.rows(listId)).map(r => r.data), before);
  await h.ok('undo', { importId: first.id, confirm: 'UNDO' });
  assert.equal((await h.rows(listId)).length, 0);
  await h.load(listId, ROWS);
});

test('an opt-out survives undo, a fresh import, another list and an edited phone', async () => {
  const h = host();
  const a = await h.list(), b = await h.list();
  const head = `${HEAD},Do Not Contact`;
  const p = await h.load(a, [`${ROWS[0]},yes`, `${ROWS[1]},no`], head);
  await h.ok('undo', { importId: p.id, confirm: 'UNDO' });
  await h.load(b, ROWS);
  const cafe = (await h.rows(b, 'Pickaxe'))[0];
  assert.deepEqual(cafe.optedOut, ['mail', 'human_call', 'email']);
  await h.ok('editEntry', { entryId: cafe.id, patch: { phone: '303-555-0177', address: '11 Sample Street', email: '' } });
  await h.ok('release', { listId: b, confirm: 'RELEASE' });
  for (const purpose of ['mail', 'human_call']) {
    const out = await h.ok('export', { listIds: [b], purpose, reason: 'Made-up export test', confirm: 'EXPORT' });
    assert.equal(out.skipped.opted_out, 1); assert.ok(!out.csv.includes('Pickaxe'));
  }
  assert.equal((await h.post('optIn', { entryId: cafe.id, channel: 'mail', evidence: 'no' })).status, 400);
  await h.ok('optIn', { entryId: cafe.id, channel: 'mail', evidence: 'Made-up signed card dated 2026-12-23' });
  assert.deepEqual((await h.rows(b, 'Pickaxe'))[0].optedOut, ['human_call', 'email']);
});

test('a rejected, repeated or unclear row still records its opt-out', async () => {
  const h = host();
  const listId = await h.list(), head = `${HEAD},Do Not Call`;
  const p = await h.load(listId, [`${ROWS[0]},no`, `${ROWS[0]},yes`, `${ROWS[1]},maybe`], head);
  assert.deepEqual([p.counts.duplicate, p.counts.rejected], [1, 1]);
  assert.deepEqual((await h.rows(listId))[0].optedOut, ['human_call']);
  await h.load(listId, [ROWS[1]]);
  assert.deepEqual((await h.rows(listId, 'Ore'))[0].optedOut, ['human_call']);
});

test('a list on hold, past its license, or not cleared for a use cannot be exported', async () => {
  const h = host();
  const ask = (listIds, purpose = 'mail') => h.post('export', { listIds, purpose, reason: 'Made-up export test', confirm: 'EXPORT' });
  const listId = await h.list({ uses: ['mail'], license_never_expires: false, license_expires: '2026-12-31' });
  await h.load(listId, ROWS);
  assert.match((await ask([listId])).body.error, /on hold/);
  await h.ok('release', { listId, confirm: 'RELEASE' });
  assert.equal((await ask([listId])).status, 200);
  assert.match((await ask([listId], 'human_call')).body.error, /not allowed/);
  assert.equal((await ask([listId], 'text')).status, 400);
  const held = await h.list();
  assert.equal((await ask([listId, held])).status, 409, 'one held list stops the whole export');
  h.clock.at = new Date('2027-01-01T10:00:00Z');
  assert.match((await ask([listId])).body.error, /license has expired/);
  assert.equal((await h.post('release', { listId, confirm: 'RELEASE' })).status, 409);
  await h.ok('updateList', { listId, ...BASE });
  assert.match((await ask([listId])).body.error, /on hold/);
});

test('someone else must release a list, unless an owner does it, and the log says so', async () => {
  const h = host();
  await h.ok('grant', { email: ADMIN, role: 'list_admin' });
  await h.ok('grant', { email: REVIEWER, role: 'compliance_reviewer' });
  const listId = await h.as(ADMIN).list();
  assert.equal((await h.post('release', { listId, confirm: 'RELEASE' })).status, 403);
  await h.as(REVIEWER).ok('release', { listId, confirm: 'RELEASE' });
  const own = await h.as(OWNER).list();
  await h.ok('release', { listId: own, confirm: 'RELEASE' });
  assert.equal((await h.get('?view=activity')).body.rows.find(r => r.action === 'list released').detail.released_own_list, true);
});

test('calling residents needs a fresh Do Not Call check, and email needs dated consent', async () => {
  const h = host();
  const head = 'Name,Address,City,State,Zip,Phone,Email,Email Consent,Consent Source,Consent Date';
  const people = ['Pat Placeholder,1 Test Lane,Testville,CO,80000,303-555-0111,pat@people.example,yes,Made-up web form,2026-12-01', 'Sam Sample,2 Test Lane,Testville,CO,80000,303-555-0112,sam@people.example,,,'];
  const listId = await h.list({ kind: 'resident' });
  await h.load(listId, people, head);
  await h.ok('release', { listId, confirm: 'RELEASE' });
  const ask = purpose => h.post('export', { listIds: [listId], purpose, reason: 'Made-up export test', confirm: 'EXPORT' });
  assert.match((await ask('human_call')).body.error, /Do Not Call/);
  const mail = (await ask('email')).body;
  assert.deepEqual([mail.count, mail.skipped.no_email_consent], [1, 1]);
  assert.equal(mail.csv, 'full_name,business,email,list\r\n' + `Pat Placeholder,,pat@people.example,${(await h.get()).body.lists[0].name}\r\n`);
  await h.load(listId, ['Pat Placeholder,1 Test Lane,Testville,CO,80000,,pat.new@people.example,,,'].map(r => `${r},`), head.replace(',Consent Date', ',Consent Date,Other'));
  assert.equal((await ask('email')).status, 409, 'consent does not follow a new address');
  await h.ok('updateList', { listId, ...BASE, dnc_checked_on: '2026-12-20' });
  await h.ok('release', { listId, confirm: 'RELEASE' });
  assert.equal((await ask('human_call')).status, 200);
});

test('exports carry only the columns for that use, and formulas are made harmless', async () => {
  const h = host();
  const listId = await h.list();
  await h.load(listId, ['"=HYPERLINK(""http://bad.example"")",1 Sample Street,Testville,CO,80000,303-555-0101,x@y.example']);
  await h.ok('release', { listId, confirm: 'RELEASE' });
  assert.equal((await h.post('export', { listIds: [listId], purpose: 'mail', confirm: 'EXPORT' })).status, 400, 'needs a reason');
  const { csv } = await h.ok('export', { listIds: [listId], purpose: 'mail', reason: 'Made-up export test', confirm: 'EXPORT' });
  assert.ok(csv.includes(`"'=HYPERLINK`)); assert.ok(!csv.includes('x@y.example') && !csv.includes('5550101'));
  assert.equal(csvCell('+13035550101'), '+13035550101'); assert.equal(csvCell('+1+cmd'), "'+1+cmd");
});

test('subscribers stay in the sheet: linked by ID, never edited here', async () => {
  const h = host();
  assert.equal((await h.post('createList', { ...BASE, name: 'Subs', kind: 'subscriber' })).status, 400);
  const listId = await h.list();
  await h.load(listId, [`${ROWS[0]},WRC-999`], `${HEAD},Sub ID`);
  const r = await h.post('editEntry', { entryId: (await h.rows(listId))[0].id, patch: { phone: '303-555-0188' } });
  assert.equal(r.status, 409); assert.match(r.body.error, /subscriber sheet/);
});

test('the activity log cannot be changed, notices tampering, and holds no contact details', async () => {
  const h = host();
  const listId = await h.list();
  await h.load(listId, ROWS);
  const cafe = (await h.rows(listId, 'Pickaxe'))[0];
  await h.ok('editEntry', { entryId: cafe.id, patch: { phone: '303-555-0155' } });
  await h.ok('optOut', { entryId: cafe.id, channels: ['email'], evidence: 'Asked by phone' });
  await h.ok('release', { listId, confirm: 'RELEASE' });
  await h.ok('export', { listIds: [listId], purpose: 'mail', reason: 'Made-up export test', confirm: 'EXPORT' });
  const log = (await h.get('?view=activity')).body;
  assert.equal(log.chain.ok, true);
  for (const a of ['list created', 'import checked', 'import saved', 'row edited', 'opt-out recorded', 'list released', 'list exported']) assert.ok(log.rows.some(r => r.action === a), a);
  const text = JSON.stringify(log.rows);
  for (const secret of ['Pickaxe', '5550155', 'pickaxe.example', 'Sample Street']) assert.ok(!text.includes(secret), secret);
  const db = new DatabaseSync(join(h.directory, 'lists.db'));
  assert.throws(() => db.exec("UPDATE activity SET actor = 'x'"), /append-only/);
  assert.throws(() => db.exec('DELETE FROM activity'), /append-only/);
  assert.throws(() => db.exec('DELETE FROM suppression_events'), /append-only/);
  db.exec("DROP TRIGGER activity_no_update; UPDATE activity SET actor = 'x' WHERE seq = 2");
  assert.deepEqual((await h.get('?view=activity')).body.chain, { ok: false, brokenAt: 2 });
});

test('files are private to the app, and a backup copy opens with the same rows', async () => {
  const h = host();
  const listId = await h.list();
  await h.load(listId, ROWS);
  assert.equal(statSync(join(h.directory, 'lists.db')).mode & 0o777, 0o600);
  const dest = join(mkdtempSync(join(tmpdir(), 'backup-')), 'copy.db');
  const run = spawnSync(process.execPath, [fileURLToPath(new URL('../scripts/lists-snapshot.mjs', import.meta.url)), dest], { env: { ...process.env, SATCOM_LISTS_DIR: h.directory }, encoding: 'utf8' });
  const report = JSON.parse(run.stdout);
  assert.deepEqual([report.check, report.lists, report.rows], ['ok', 1, 3]);
  assert.equal(statSync(dest).mode & 0o777, 0o600);
  assert.ok(!run.stdout.includes('Pickaxe'));
});

test('row checks: consent, ZIP+4, phones and names', () => {
  const ok = r => checkRow({ full_name: 'Pat Placeholder', phone: '1 (303) 555-0111', ...r }, 'resident');
  assert.equal(ok({}).data.phone, '+13035550111');
  assert.equal(ok({ address: '1 Test Ln', city: 'Testville', state: 'co', zip: '800001234' }).data.zip, '80000-1234');
  assert.ok(ok({ email: 'a@b.example', email_consent: 'yes' }).errors.length);
  assert.ok(ok({ email: 'a@b.example', email_consent: 'yes', consent_source: 'form', consent_date: '2026-02-30' }).errors.length);
  assert.ok(ok({ title: '4111 1111 1111 1111' }).errors.length);
});

test('the page never keeps an uploaded file in the browser, and the API stays behind the gate', async () => {
  const page = readFileSync(new URL('../csv-manager.html', import.meta.url), 'utf8');
  assert.match(page, /activeKey\.startsWith\('upload:'\)/);
  assert.match(page, /js\/list-desk\.mjs/);
  const ui = readFileSync(new URL('../js/list-desk.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(ui, /localStorage|sessionStorage|indexedDB|innerHTML|insertAdjacentHTML|console\./);
  const gate = readFileSync(new URL('../lib/clerk-gate.js', import.meta.url), 'utf8');
  const open = gate.slice(gate.indexOf('PUBLIC_EXACT = '), gate.indexOf('UNGATED_HOSTS = '));
  assert.doesNotMatch(open, /lists|csv-manager/);
});
