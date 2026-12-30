// CSV reading, column mapping, row checks and matching keys for saved lists. Pure functions, no storage.
export const FIELDS = [
  'full_name', 'first_name', 'last_name', 'business', 'title', 'address', 'city', 'state', 'zip', 'county',
  'phone', 'email', 'sub_id', 'email_consent', 'consent_source', 'consent_date',
  'do_not_contact', 'do_not_mail', 'do_not_call', 'do_not_email',
];
export const CONTACT_FIELDS = FIELDS.slice(0, 13);
const OPT_OUTS = { do_not_contact: ['mail', 'human_call', 'email'], do_not_mail: ['mail'], do_not_call: ['human_call'], do_not_email: ['email'] };
export const CHANNELS = ['mail', 'human_call', 'email'];
export const LIMITS = { bytes: 7 * 1024 * 1024, rows: 50000, columns: 120, cell: 300 };

export class ListError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

/** Strict parser: a broken quote stops the file instead of quietly joining rows. */
export function parseCsv(input) {
  const text = String(input ?? '').replace(/^\uFEFF/, '');
  if (Buffer.byteLength(text) > LIMITS.bytes) throw new ListError('This file is larger than 7 MB. Split it and load the parts one at a time.', 413);
  if (text.includes('\u0000') || text.includes('\uFFFD')) throw new ListError('This file is not clean UTF-8 text. Save it as "CSV UTF-8" and try again.');
  const rows = [];
  let row = [], field = '', quoted = false, closed = false, line = 1, start = 1;
  const endField = () => { row.push(field.trim()); field = ''; closed = false; };
  const endRow = () => { endField(); if (row.some(Boolean)) rows.push({ line: start, cells: row }); row = []; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') { quoted = false; closed = true; }
      else { if (c === '\n') line++; field += c; }
    } else if (c === '"') {
      if (field.trim() || closed) throw new ListError(`Line ${line} has a quote in the middle of a value.`);
      field = ''; quoted = true;
    } else if (c === ',') endField();
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      endRow(); line++; start = line;
      if (rows.length > LIMITS.rows + 1) throw new ListError(`This file has more than ${LIMITS.rows.toLocaleString('en-US')} rows. Split it first.`, 413);
    } else {
      if (closed && c.trim()) throw new ListError(`Line ${line} has text after a closing quote.`);
      if (!closed) field += c;
    }
  }
  if (quoted) throw new ListError(`A quote that opens on line ${start} is never closed.`);
  if (field || row.length) endRow();
  if (rows.length < 2) throw new ListError('This file has no rows under its headings.');
  const headers = rows[0].cells;
  if (headers.length > LIMITS.columns) throw new ListError('This file has too many columns.');
  if (headers.some(h => !h)) throw new ListError('Every column needs a heading.');
  const seen = new Set();
  for (const h of headers) {
    const k = h.toLowerCase();
    if (seen.has(k)) throw new ListError(`Two columns are both called "${h.slice(0, 60)}".`);
    seen.add(k);
  }
  return { headers, rows: rows.slice(1) };
}

const slug = v => String(v).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const ALIASES = {
  full_name: ['name', 'full_name', 'contact', 'contact_name', 'resident', 'owner_name'],
  first_name: ['first', 'first_name', 'firstname', 'fname'], last_name: ['last', 'last_name', 'lastname', 'lname', 'surname'],
  business: ['business', 'business_name', 'company', 'company_name', 'organization'], title: ['title', 'job_title'],
  address: ['address', 'address_1', 'address1', 'street', 'street_address', 'mailing_address'], city: ['city', 'town', 'mailing_city'],
  state: ['state', 'st', 'mailing_state'], zip: ['zip', 'zip_code', 'zipcode', 'postal_code', 'mailing_zip'], county: ['county'],
  phone: ['phone', 'phone_number', 'telephone', 'tel', 'business_phone'], email: ['email', 'email_address', 'e_mail'],
  sub_id: ['sub_id', 'subscriber_id'], email_consent: ['email_consent', 'email_opt_in'],
  consent_source: ['consent_source'], consent_date: ['consent_date'],
  do_not_contact: ['do_not_contact', 'dnc'], do_not_mail: ['do_not_mail', 'no_mail'],
  do_not_call: ['do_not_call', 'no_call'], do_not_email: ['do_not_email', 'unsubscribed', 'email_unsubscribed', 'no_email'],
};
export function suggestMapping(headers) {
  const map = {};
  for (const h of headers) {
    const field = FIELDS.find(f => !Object.values(map).includes(f) && ALIASES[f].includes(slug(h)));
    if (field) map[h] = field;
  }
  return map;
}
export function checkMapping(headers, mapping) {
  if (!mapping || typeof mapping !== 'object' || Array.isArray(mapping)) throw new ListError('Match the columns first.');
  const out = {}, used = new Set();
  for (const [h, f] of Object.entries(mapping)) {
    if (!f) continue;
    if (!headers.includes(h)) throw new ListError(`The file has no column called "${String(h).slice(0, 60)}".`);
    if (!FIELDS.includes(f)) throw new ListError('One column is matched to a field that does not exist.');
    if (used.has(f)) throw new ListError(`Two columns are matched to "${f}".`);
    used.add(f); out[h] = f;
  }
  if (!['full_name', 'first_name', 'last_name', 'business'].some(f => used.has(f))) throw new ListError('Match a name or a business column.');
  return out;
}

export function isDate(v) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v))) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}
function flag(v) {
  const s = String(v ?? '').trim().toLowerCase();
  if (['', 'no', 'n', 'false', '0'].includes(s)) return false;
  if (['yes', 'y', 'true', '1', 'x'].includes(s)) return true;
  return null;
}
function luhn(digits) {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let n = Number(digits[digits.length - 1 - i]);
    if (i % 2) { n *= 2; if (n > 9) n -= 9; }
    sum += n;
  }
  return sum % 10 === 0;
}
function looksSecret(v) {
  if (/\b\d{3}-\d{2}-\d{4}\b/.test(v)) return true;
  return (v.match(/\b(?:\d[ -]?){13,19}\b/g) || []).some(m => luhn(m.replace(/\D/g, '')));
}

/** Check one row. Returns clean contact fields, opt-out channels and the reasons it cannot be saved. */
export function checkRow(raw, kind) {
  const errors = [], data = {};
  for (const f of CONTACT_FIELDS) data[f] = String(raw[f] ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();
  for (const f of FIELDS) {
    const v = String(raw[f] ?? '');
    if (v.length > LIMITS.cell) errors.push(`${f} is too long`);
    if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(v)) errors.push(`${f} has hidden characters`);
    if (looksSecret(v)) errors.push(`${f} looks like a card or Social Security number`);
  }
  if (!data.full_name) data.full_name = [data.first_name, data.last_name].filter(Boolean).join(' ');
  if (kind === 'business' ? !data.business : !data.full_name) errors.push(kind === 'business' ? 'no business name' : 'no person name');
  if (data.state) {
    data.state = data.state.toUpperCase();
    if (!/^[A-Z]{2}$/.test(data.state)) errors.push('state must be two letters');
  }
  if (data.zip) {
    const m = /^(\d{5})(?:-?(\d{4}))?$/.exec(data.zip);
    if (m) data.zip = m[2] ? `${m[1]}-${m[2]}` : m[1]; else errors.push('ZIP must have 5 or 9 digits');
  }
  if (data.phone) {
    const d = data.phone.replace(/^\+?1(?=\D*\d{3}\D*\d{3}\D*\d{4}$)/, '').replace(/[\s().-]/g, '');
    if (/^[2-9]\d{2}[2-9]\d{6}$/.test(d)) data.phone = `+1${d}`; else errors.push('phone is not a valid US number');
  }
  if (data.email) {
    data.email = data.email.toLowerCase();
    if (!/^[^\s@"<>(),;:]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(data.email)) errors.push('email is not valid');
  }
  if (data.sub_id) {
    data.sub_id = data.sub_id.toUpperCase();
    if (!/^[A-Z]{2,5}-\d{1,7}$/.test(data.sub_id)) errors.push('subscriber ID must look like WRC-123');
  }
  if (data.address && !(data.city && data.state && data.zip)) errors.push('address needs a city, state and ZIP');
  if (!data.address && !data.phone && !data.email) errors.push('no address, phone or email');
  const optOuts = new Set();
  for (const [f, channels] of Object.entries(OPT_OUTS)) {
    const v = flag(raw[f]);
    if (v === null) errors.push(`${f} must be yes or no`);
    // An unclear answer counts as an opt-out too, so a rejected row can never lose one.
    if (v !== false) channels.forEach(c => optOuts.add(c));
  }
  const consent = flag(raw.email_consent);
  if (consent === null) errors.push('email_consent must be yes or no');
  if (consent) {
    data.consent_source = String(raw.consent_source ?? '').trim();
    data.consent_date = String(raw.consent_date ?? '').trim();
    if (!data.email) errors.push('email consent without an email');
    if (!data.consent_source || !isDate(data.consent_date)) errors.push('email consent needs a source and a date like 2026-12-24');
  }
  return { data, errors, optOuts: [...optOuts] };
}

const ABBR = { street: 'st', avenue: 'ave', road: 'rd', drive: 'dr', lane: 'ln', court: 'ct', circle: 'cir', boulevard: 'blvd', highway: 'hwy', parkway: 'pkwy', place: 'pl', trail: 'trl', terrace: 'ter', north: 'n', south: 's', east: 'e', west: 'w', suite: 'ste', apartment: 'apt', unit: 'unit' };
const plain = v => String(v || '').normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f'.]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
const plainAddress = v => plain(v).split(' ').map(w => ABBR[w] || w).join(' ');
const plainBusiness = v => plain(v).replace(/^the /, '').replace(/ (inc|llc|ltd|corp|co|company|incorporated)$/, '');
/** Same record: name + business + address + ZIP, or phone, or email when there is no address. */
export function identityKey(d) {
  const who = `${plain(d.full_name)}|${plainBusiness(d.business)}`;
  if (d.address) return `a:${who}|${plainAddress(d.address)}|${String(d.zip).slice(0, 5)}`;
  return d.phone ? `p:${who}|${d.phone}` : `e:${who}|${d.email}`;
}
/** Every way this contact can be recognised in another list. Used to flag, never to merge. */
export function matchKeys(d) {
  const names = [plain(d.full_name), plainBusiness(d.business)].filter(Boolean);
  const keys = [];
  if (d.email) keys.push(`email:${d.email}`);
  for (const n of names) {
    if (d.phone) keys.push(`phone:${n}|${d.phone}`);
    if (d.address) keys.push(`home:${n}|${plainAddress(d.address)}|${String(d.zip).slice(0, 5)}`);
  }
  if (d.sub_id) keys.push(`sub:${d.sub_id}`);
  return [...new Set(keys)];
}
/** Opt-outs also cover a shared phone number, which is the careful direction to be wrong in. */
export function suppressionKeys(d) {
  return [...new Set([...matchKeys(d), ...(d.phone ? [`tel:${d.phone}`] : [])])];
}

export function csvCell(value) {
  let v = String(value ?? '');
  // Stop a spreadsheet from running a value as a formula. Our own +1 phone numbers are safe digits.
  if (/^[=+\-@\t\r]/.test(v) && !/^\+1\d{10}$/.test(v)) v = `'${v}`;
  return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}
