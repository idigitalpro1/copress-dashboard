// The one door to saved lists. Sign-in is checked by the caller's guard, then the role, then the origin.
import { ListError, LIMITS } from './rules.mjs';
import { ROLES, parseOwners, resolveAccess } from './roles.mjs';
import { openListStore } from './store.mjs';

const READS = {
  search: ['lists:view', (s, p) => s.search({ listId: p.get('list'), term: p.get('q') || '', page: page(p) })],
  import: ['lists:import', (s, p) => s.importView(p.get('id'), p.get('outcome'), page(p))],
  activity: ['audit:view', (s, p) => ({ chain: s.verifyActivity(), rows: s.activity({ before: page(p, 'before') }) })],
  members: ['access:view', s => ({ members: s.members() })],
};
const WRITES = {
  createList: ['lists:create', (s, b, a) => s.createList(b, a.email)],
  updateList: ['lists:create', (s, b, a) => s.updateList(b.listId, b, a.email)],
  hold: ['lists:hold', (s, b, a) => s.hold(b.listId, b.reason, a.email)],
  release: ['lists:release', (s, b, a) => s.release(b.listId, b.confirm, a)],
  inspect: ['lists:import', (s, b) => s.inspect(b.csv)],
  preview: ['lists:import', (s, b, a) => s.preview(b, a.email)],
  apply: ['lists:import', (s, b, a) => s.apply(b.importId, b, a.email)],
  discard: ['lists:import', (s, b, a) => s.discard(b.importId, a.email)],
  undo: ['lists:import', (s, b, a) => s.undo(b.importId, b, a.email)],
  editEntry: ['lists:edit', (s, b, a) => s.editEntry(b.entryId, b.patch, a.email)],
  optOut: ['lists:edit', (s, b, a) => s.optOut(b.entryId, b.channels, b.evidence, a.email)],
  optIn: ['lists:release', (s, b, a) => s.optIn(b.entryId, b.channel, b.evidence, a.email)],
  export: ['lists:export', (s, b, a) => s.export(b, a.email)],
  grant: ['access:manage', (s, b, a) => s.grant(b.email, b.role, a.email)],
  revoke: ['access:manage', (s, b, a) => s.revoke(b.email, a.email)],
};
function page(p, name = 'page') {
  const n = Number(p.get(name) || 0);
  if (!Number.isSafeInteger(n) || n < 0) throw new ListError('That page number is not valid.');
  return n;
}
export function sameOrigin(req) {
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
  const local = /^(localhost|127\.0\.0\.1)(:|$)/.test(host);
  const proto = String(req.headers['x-forwarded-proto'] || (local ? 'http' : 'https'));
  return req.headers.origin === `${proto}://${host}` && req.headers['x-satcom-lists'] === '1';
}
async function readBody(req) {
  if (!String(req.headers['content-type'] || '').startsWith('application/json')) throw new ListError('Send JSON.', 415);
  const limit = LIMITS.bytes + 1024 * 1024, chunks = [];
  let bytes = 0;
  for await (const c of req) {
    bytes += c.length;
    if (bytes > limit) throw new ListError('This file is too large to send at once.', 413);
    chunks.push(c);
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (body && typeof body === 'object' && !Array.isArray(body)) return body;
  } catch { /* falls through */ }
  throw new ListError('That request could not be read.');
}

export function createListsHandler({ guard, env = process.env, now, open = openListStore }) {
  let store;
  function getStore() {
    // Lists stay on the private host. A cloud copy of this app refuses, even if someone sets the folder there.
    if (env.VERCEL) throw new ListError('Saved lists only run on the private SATCOM host.', 503);
    return store ||= open({ directory: env.SATCOM_LISTS_DIR, now });
  }
  return async function handler(req, res) {
    const send = (status, body) => { res.statusCode = status; res.end(JSON.stringify(body)); };
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Referrer-Policy', 'no-referrer');
    if (!['GET', 'POST'].includes(req.method)) { res.setHeader('Allow', 'GET, POST'); return send(405, { error: 'Not allowed.' }); }
    const auth = await guard(req, res);
    if (!auth) return undefined; // The guard has already answered 401, 403 or 503.
    let s, access, action = '';
    try {
      s = getStore();
      const email = String(auth.email || '').trim().toLowerCase();
      access = resolveAccess(email, email ? s.memberRole(email) : null, parseOwners(env.SATCOM_LISTS_OWNERS));
      const need = capability => {
        if (access.capabilities.includes(capability)) return;
        const e = new ListError(access.role ? `Your role (${ROLES[access.role]?.label || access.role}) can't do this.` : 'You have no role for saved lists yet. An owner can give you one.', 403);
        e.denied = capability;
        throw e;
      };
      if (req.method === 'GET') {
        const params = new URL(req.url, 'https://satcom.invalid').searchParams;
        action = params.get('view') || 'home';
        if (action === 'home') {
          if (!access.role) need('lists:view');
          return send(200, { access, roles: Object.entries(ROLES).map(([id, r]) => ({ id, label: r.label })),
            lists: access.capabilities.includes('lists:view') ? s.lists() : [] });
        }
        const read = Object.hasOwn(READS, action) && READS[action];
        if (!read) throw new ListError('Not found.', 404);
        need(read[0]);
        return send(200, read[1](s, params));
      }
      if (!sameOrigin(req)) throw new ListError('Open CSV Manager on this host before saving.', 403);
      const body = await readBody(req);
      action = String(body.action || '');
      const write = Object.hasOwn(WRITES, action) && WRITES[action];
      if (!write) throw new ListError('Not found.', 404);
      need(write[0]);
      return send(200, write[1](s, body, access));
    } catch (e) {
      if (e.denied && access?.email) { try { s.note(access.email, 'refused', null, { action, needs: e.denied }); } catch { /* the refusal still stands */ } }
      if (!(e instanceof ListError)) console.error('Saved lists failed:', e?.code || e?.name);
      return send(e instanceof ListError ? e.status : 503, { error: e instanceof ListError ? e.message : 'Saved lists are unavailable. Nothing was saved.' });
    }
  };
}
