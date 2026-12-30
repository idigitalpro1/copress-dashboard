// Saved lists on the CSV Manager page. Contact rows live in memory only: nothing is kept in this browser.
const API = '/api/lists';
const USES = { mail: 'Mail', human_call: 'Call by a person', email: 'Email' };
const FIELD_NAMES = {
  full_name: 'Full name', first_name: 'First name', last_name: 'Last name', business: 'Business', title: 'Job title',
  address: 'Street address', city: 'City', state: 'State', zip: 'ZIP', county: 'County', phone: 'Phone', email: 'Email',
  sub_id: 'Subscriber ID', email_consent: 'Email consent (yes or no)', consent_source: 'Where consent was given', consent_date: 'Consent date',
  do_not_contact: 'Do not contact', do_not_mail: 'Do not mail', do_not_call: 'Do not call', do_not_email: 'Do not email',
};
const OUTCOMES = { new: 'New', update: 'Changes a saved row', unchanged: 'Already saved', duplicate: 'Repeated in the file', rejected: 'Rejected' };
export const number = n => Number(n || 0).toLocaleString('en-US');

/** Build elements from plain values. Text always goes in as text, so a cell can never run as code. */
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k === 'class') node.className = v;
    else node.setAttribute(k, v === true ? '' : String(v));
  }
  node.append(...children.flat().filter(c => c != null && c !== false));
  return node;
}
export async function request(body, query = '') {
  const res = await fetch(API + query, body
    ? { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json', 'X-Satcom-Lists': '1' }, body: JSON.stringify(body) }
    : { cache: 'no-store' });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(out.error || 'Saved lists did not answer. Nothing was saved.'), { status: res.status });
  return out;
}

export function countsLine(c) {
  return `${number(c.rows)} rows: ${number(c.new)} new, ${number(c.update)} changed, ${number(c.unchanged)} already saved, ${number(c.duplicate)} repeated, ${number(c.rejected)} rejected`;
}
export function skippedLine(s) {
  const parts = [[s.opted_out, 'opted out'], [s.missing_contact, 'with nothing to reach them by'], [s.no_email_consent, 'without email consent'], [s.repeated, 'repeated']];
  return parts.filter(([n]) => n).map(([n, t]) => `${number(n)} ${t}`).join(', ') || 'none';
}

function start(root) {
  let home = null;
  const can = c => home.access.capabilities.includes(c);
  const body = el('div', { style: 'padding:16px;display:grid;gap:18px' });
  const status = el('div', { class: 'notice', role: 'status', hidden: true });
  const work = el('div', { style: 'display:grid;gap:14px' });
  const say = (text, bad) => { status.hidden = !text; status.textContent = text; status.style.color = bad ? '#ffb2a8' : ''; };
  const button = (label, fn, cls = '') => el('button', { type: 'button', class: `btn small ${cls}`, onclick: async e => {
    const b = e.currentTarget; b.disabled = true; say('');
    try { await fn(); } catch (err) { say(err.message, true); } finally { b.disabled = false; }
  } }, label);
  const input = (name, props = {}) => el('input', { class: 'input', name, ...props });
  const field = (label, control) => el('label', { style: 'display:grid;gap:5px;font-size:12px;color:var(--muted)' }, label, control);
  const grid = (...c) => el('div', { style: 'display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(210px,1fr))' }, ...c);
  const row = (...c) => el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center' }, ...c);
  const heading = t => el('div', { class: 'panel-title', role: 'heading', 'aria-level': 2 }, t);
  const show = (...nodes) => { work.replaceChildren(...nodes.flat().filter(n => n != null && n !== false)); work.scrollIntoView({ block: 'nearest' }); };
  const table = (heads, rows) => el('div', { class: 'table-wrap', style: 'min-height:0;max-height:460px' }, el('table', {},
    el('thead', {}, el('tr', {}, heads.map(h => el('th', { scope: 'col' }, h)))),
    el('tbody', {}, rows.map(cells => el('tr', {}, cells.map(c => el('td', {}, c ?? '')))))));
  const pager = (page, more, go) => row(page > 0 && button('Previous 100', () => go(page - 1)), more && button('Next 100', () => go(page + 1)));

  function useBoxes(selected = []) {
    const boxes = Object.entries(USES).map(([id, label]) => [id, el('input', { type: 'checkbox', value: id, checked: selected.includes(id) }), label]);
    return { node: el('fieldset', { style: 'border:0;display:flex;gap:14px;flex-wrap:wrap;font-size:12px' }, el('legend', { style: 'margin-bottom:6px;color:var(--muted)' }, 'Allowed uses'), boxes.map(([, b, label]) => el('label', {}, b, ` ${label}`))),
      value: () => boxes.filter(([, b]) => b.checked).map(([id]) => id) };
  }
  function listForm(l) {
    const name = input('name', { maxlength: 80 });
    const kind = el('select', { class: 'input' }, el('option', { value: 'business' }, 'Businesses'), el('option', { value: 'resident' }, 'Residents'));
    const source = input('source', { value: l?.source, placeholder: 'Who it came from' }), date = input('source_date', { type: 'date', value: l?.source_date });
    const license = input('license', { value: l?.license, placeholder: 'What the terms let us do' });
    const ends = input('license_expires', { type: 'date', value: l?.license_expires }), never = el('input', { type: 'checkbox', checked: l && !l.license_expires });
    const dnc = input('dnc', { type: 'date', value: l?.dnc_checked_on }), uses = useBoxes(l?.uses);
    show(heading(l ? `Change the rules for ${l.name}` : 'New list'),
      el('p', { class: 'panel-note' }, 'The list stays on hold after this, until someone releases it.'),
      grid(!l && field('List name', name), !l && field('What it holds', kind), field('Source', source), field('Date of the source', date), field('License or terms', license),
        field('License ends', ends), field('Do Not Call check (residents)', dnc)),
      el('label', { style: 'font-size:12px' }, never, ' The license has no end date'), uses.node,
      row(button(l ? 'Save rules' : 'Create list', async () => {
        await request({ action: l ? 'updateList' : 'createList', listId: l?.id, name: name.value, kind: kind.value, source: source.value, source_date: date.value,
          license: license.value, license_expires: ends.value || null, license_never_expires: never.checked, dnc_checked_on: dnc.value || null, uses: uses.value() });
        work.replaceChildren(); await refresh(); say(l ? 'Rules saved. The list is on hold.' : 'List created, on hold.');
      }, 'primary'), button('Cancel', () => work.replaceChildren())));
  }

  function uploadForm(l) {
    const file = el('input', { type: 'file', accept: '.csv,text/csv', 'aria-label': 'CSV file' });
    show(heading(`Add a file to ${l.name}`), el('p', { class: 'panel-note' }, 'The file is checked first. Nothing is saved until you type APPLY.'), file, button('Read columns', async () => {
      const f = file.files[0];
      if (!f) throw new Error('Choose a CSV file.');
      if (f.size > 7 * 1024 * 1024) throw new Error('This file is larger than 7 MB. Split it and load the parts one at a time.');
      const csv = new TextDecoder('utf-8').decode(await f.arrayBuffer());
      const info = await request({ action: 'inspect', csv });
      const picks = info.headers.map(h => [h, el('select', { class: 'input', 'aria-label': `Field for ${h}` }, el('option', { value: '' }, 'Leave out'),
        Object.entries(FIELD_NAMES).map(([id, label]) => el('option', { value: id, selected: info.mapping[h] === id }, label)))]);
      show(heading(`Match the columns in ${f.name}`), el('p', { class: 'panel-note' }, `${number(info.rows)} rows. A column you leave out is not saved.`),
        table(['Column in the file', 'Save it as'], picks), row(button('Check the file', async () => {
          const mapping = Object.fromEntries(picks.map(([h, s]) => [h, s.value]));
          await checked(l, await request({ action: 'preview', listId: l.id, fileName: f.name, csv, mapping }));
        }, 'primary'), button('Cancel', () => work.replaceChildren())));
    }, 'primary'));
  }
  async function checked(l, p, outcome = p.counts.rejected ? 'rejected' : 'new', page = 0) {
    const view = await request(null, `?view=import&id=${encodeURIComponent(p.id)}&outcome=${outcome}&page=${page}`);
    const confirm = input('confirm', { autocomplete: 'off', style: 'max-width:160px', 'aria-label': 'Type APPLY to save' });
    show(heading(`Check result for ${l.name}`), el('p', {}, countsLine(p.counts)),
      el('p', { class: 'panel-note' }, `${number(p.counts.in_other_lists)} are also in another list. ${number(p.counts.opted_out)} have an opt-out.${p.dropped.length ? ` Columns left out: ${p.dropped.join(', ')}.` : ''}`),
      row(Object.entries(OUTCOMES).map(([id, label]) => button(`${label} (${number(p.counts[id])})`, () => checked(l, p, id), id === outcome ? 'primary' : ''))),
      table(['Line', 'Contact', 'Why', 'Also in'], view.rows.map(r => [String(r.line), [r.data.business, r.data.full_name, r.data.address, r.data.city, r.data.zip, r.data.phone, r.data.email].filter(Boolean).join(', '), r.reason, r.other_lists.join(', ')])),
      pager(page, view.rows.length === 100, n => checked(l, p, outcome, n)),
      row(field('Type APPLY to save', confirm), button('Save to the list', async () => {
        await request({ action: 'apply', importId: p.id, sha256: p.sha256, confirm: confirm.value });
        work.replaceChildren(); await refresh(); say(`Saved to ${l.name}. You can undo it from the list.`);
      }, 'primary'), button('Discard', async () => { await request({ action: 'discard', importId: p.id }); work.replaceChildren(); await refresh(); })));
  }
  function confirmForm(title, note, word, fn, extra) {
    const typed = input('confirm', { autocomplete: 'off', style: 'max-width:160px', 'aria-label': `Type ${word}` });
    show(heading(title), el('p', { class: 'panel-note' }, note), extra, row(field(`Type ${word}`, typed), button('Confirm', async () => {
      const message = await fn(typed.value); work.replaceChildren(); await refresh(); say(message);
    }, 'warn'), button('Cancel', () => work.replaceChildren())));
  }
  function undoForm(l, i) {
    const drop = el('input', { type: 'checkbox' });
    confirmForm(`Undo ${i.file_name}`, 'This puts the list back as it was before this file. Opt-outs stay recorded.', 'UNDO', async word => {
      const r = await request({ action: 'undo', importId: i.id, confirm: word, dropEdits: drop.checked });
      return `Undone: ${number(r.removed)} rows removed, ${number(r.restored)} put back.`;
    }, el('label', { style: 'font-size:12px' }, drop, ' Also drop edits made by hand to these rows since'));
  }

  async function searchView(listId = '', term = '', page = 0) {
    const r = await request(null, `?view=search&list=${encodeURIComponent(listId)}&q=${encodeURIComponent(term)}&page=${page}`);
    const q = input('q', { value: term, placeholder: 'Name, street, phone or email', type: 'search' });
    const pick = el('select', { class: 'input', 'aria-label': 'List' }, el('option', { value: '' }, 'All lists'), home.lists.map(l => el('option', { value: l.id, selected: l.id === listId }, l.name)));
    show(heading('Search'), row(q, pick, button('Search', () => searchView(pick.value, q.value), 'primary')), el('p', { class: 'panel-note' }, `${number(r.total)} found`),
      table(['Contact', 'List', 'Also in', 'Opted out of', ''], r.rows.map(e => [
        [e.data.business, e.data.full_name, e.data.address, e.data.city, e.data.zip, e.data.phone, e.data.email, e.data.sub_id && `subscriber ${e.data.sub_id}`].filter(Boolean).join(', '),
        e.list, e.alsoIn.join(', '), e.optedOut.map(c => USES[c]).join(', '), can('lists:edit') ? button('Open', () => entryForm(e)) : ''])),
      pager(page, (page + 1) * 100 < r.total, n => searchView(listId, term, n)));
  }
  function entryForm(e) {
    const names = ['full_name', 'business', 'title', 'address', 'city', 'state', 'zip', 'county', 'phone', 'email'];
    const inputs = names.map(n => [n, input(n, { value: e.data[n] })]);
    const out = useBoxes(['mail', 'human_call', 'email']), how = input('evidence', { placeholder: 'How and when they asked' });
    const back = input('proof', { placeholder: 'Their request, with its date' }), channel = el('select', { class: 'input' }, e.optedOut.map(c => el('option', { value: c }, USES[c])));
    out.node.querySelector('legend').textContent = 'Stop these';
    show(heading(e.data.business || e.data.full_name),
      e.data.sub_id ? el('p', { class: 'notice' }, `Subscriber ${e.data.sub_id}. Change this contact in the subscriber sheet.`) : [grid(inputs.map(([n, i]) => field(FIELD_NAMES[n], i))),
        row(button('Save changes', async () => {
          const patch = Object.fromEntries(inputs.filter(([n, i]) => i.value !== (e.data[n] || '')).map(([n, i]) => [n, i.value]));
          await request({ action: 'editEntry', entryId: e.id, patch }); await searchView(e.list_id); say('Row saved.');
        }, 'primary'))],
      out.node, row(how, button('Record opt-out', async () => { await request({ action: 'optOut', entryId: e.id, channels: out.value(), evidence: how.value }); await searchView(e.list_id); say('Opt-out recorded.'); }, 'warn')),
      can('lists:release') && e.optedOut.length && row(channel, back, button('Lift opt-out with proof', async () => { await request({ action: 'optIn', entryId: e.id, channel: channel.value, evidence: back.value }); await searchView(e.list_id); say('Opt-out lifted.'); })),
      row(button('Back to search', () => searchView(e.list_id))));
  }

  function exportForm() {
    const boxes = home.lists.map(l => [l, el('input', { type: 'checkbox', value: l.id })]);
    const purpose = el('select', { class: 'input' }, Object.entries(USES).map(([id, label]) => el('option', { value: id }, label)));
    const reason = input('reason', { placeholder: 'What this export is for' }), confirm = input('confirm', { autocomplete: 'off', style: 'max-width:160px' });
    const ask = extra => ({ action: 'export', listIds: boxes.filter(([, b]) => b.checked).map(([l]) => l.id), purpose: purpose.value, ...extra });
    show(heading('Export for one use'), el('p', { class: 'panel-note' }, 'People who opted out are always left out. The file holds only the columns that use needs.'),
      boxes.map(([l, b]) => el('label', { style: 'font-size:13px' }, b, ` ${l.name}`, l.blocks.length ? ` (${l.blocks.join(', ')})` : '')),
      grid(field('Use', purpose), field('Reason', reason), field('Type EXPORT', confirm)),
      row(button('Count first', async () => { const r = await request(ask({ dryRun: true })); say(`${number(r.count)} contacts can go. Left out: ${skippedLine(r.skipped)}.`); }),
        button('Download', async () => {
          const r = await request(ask({ reason: reason.value, confirm: confirm.value }));
          const url = URL.createObjectURL(new Blob([r.csv], { type: 'text/csv;charset=utf-8' }));
          const a = el('a', { href: url, download: `satcom-${purpose.value}-${new Date().toISOString().slice(0, 10)}.csv` });
          document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
          say(`Exported ${number(r.count)} contacts. Left out: ${skippedLine(r.skipped)}.`);
        }, 'primary')));
  }
  async function activityView(before = 0) {
    const r = await request(null, `?view=activity&before=${before}`);
    show(heading('Activity'), el('p', { class: 'panel-note' }, r.chain.ok ? 'The log is complete and unchanged.' : `The log was altered at entry ${r.chain.brokenAt}.`),
      table(['When', 'Who', 'What', 'List', 'Detail'], r.rows.map(a => [new Date(a.at).toLocaleString(), a.actor, a.action, a.list || '', JSON.stringify(a.detail)])),
      r.rows.length === 100 && button('Older', () => activityView(Number(r.rows.at(-1).seq))));
  }
  async function accessView() {
    const { members } = await request(null, '?view=members');
    const email = input('email', { type: 'email', placeholder: 'Their SATCOM sign-in email' });
    const role = el('select', { class: 'input' }, home.roles.map(r => el('option', { value: r.id }, r.label)));
    show(heading('Who has access'), el('p', { class: 'panel-note' }, 'A person also needs to be on the SATCOM sign-in list. Owners are set on the host.'),
      table(['Email', 'Role', 'Given by', ''], members.map(m => [m.email, home.roles.find(r => r.id === m.role)?.label || m.role, m.granted_by,
        can('access:manage') ? button('Remove', async () => { await request({ action: 'revoke', email: m.email }); await accessView(); }, 'warn') : ''])),
      can('access:manage') && row(email, role, button('Give access', async () => { await request({ action: 'grant', email: email.value, role: role.value }); await accessView(); }, 'primary')));
  }

  function listRow(l) {
    const latest = l.imports.find(i => i.status === 'applied');
    const reason = input('reason', { placeholder: 'Why' });
    return [
      el('div', {}, el('strong', {}, l.name), el('div', { class: 'panel-note' }, `${number(l.entries)} ${l.kind === 'business' ? 'businesses' : 'residents'}`)),
      `${l.source}, ${l.source_date}`, `${l.license}${l.license_expires ? `, ends ${l.license_expires}` : ''}`, l.uses.map(u => USES[u]).join(', '),
      l.blocks.length ? `Held: ${l.blocks.join(', ')}. ${l.status_note}` : 'Released',
      row(button('Rows', () => searchView(l.id)), can('lists:import') && button('Add file', () => uploadForm(l)), can('lists:create') && button('Rules', () => listForm(l)),
        can('lists:import') && latest && button('Undo last file', () => undoForm(l, latest), 'warn'),
        l.status === 'hold' ? can('lists:release') && button('Release', () => confirmForm(`Release ${l.name}`, `Source: ${l.source}. Terms: ${l.license}. Uses: ${l.uses.map(u => USES[u]).join(', ')}.`, 'RELEASE', async word => { await request({ action: 'release', listId: l.id, confirm: word }); return `${l.name} is released.`; }))
          : can('lists:hold') && button('Hold', () => show(heading(`Put ${l.name} on hold`), row(reason, button('Hold', async () => { await request({ action: 'hold', listId: l.id, reason: reason.value }); work.replaceChildren(); await refresh(); }, 'warn'))))),
    ];
  }
  async function refresh() {
    home = await request();
    const note = home.access.role === 'owner' ? 'You are an owner.' : `Your role: ${home.roles.find(r => r.id === home.access.role)?.label}.`;
    body.replaceChildren(el('p', { class: 'panel-note' }, `${note} Contacts stay on this host. Subscribers stay in the subscriber sheet.`),
      row(can('lists:create') && button('New list', () => listForm(), 'primary'), can('lists:view') && button('Search', () => searchView()), can('lists:export') && button('Export', exportForm),
        can('audit:view') && button('Activity', () => activityView()), can('access:view') && button('Access', accessView)),
      status, work, can('lists:view') && (home.lists.length ? table(['List', 'Source', 'License', 'Uses', 'State', ''], home.lists.map(listRow)) : el('div', { class: 'empty-state' }, el('strong', {}, 'No saved lists yet.'))) || '');
  }
  const head = note => el('div', { class: 'panel-head' }, el('div', {}, el('div', { class: 'panel-title' }, 'Saved lists'), el('div', { class: 'panel-note' }, note)));
  refresh().then(() => root.replaceChildren(head('Checked, logged and reversible'), body)).catch(err => root.replaceChildren(head(err.message)));
}

if (typeof document !== 'undefined') {
  const root = document.getElementById('list-desk');
  if (root) start(root);
}
