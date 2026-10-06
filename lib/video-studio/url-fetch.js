import net from 'node:net';
import { lookup as dnsLookup } from 'node:dns/promises';
import { Agent, fetch as undiciFetch } from 'undici';

// Server-side page fetch for the URL-to-video desk. The URL is operator-supplied but the
// server still must not become a proxy into private networks: http(s) only, standard ports,
// no credentials, every resolved address must be public, redirects are re-validated, and
// the body is size- and time-capped. Addresses are checked up front for a clear error AND
// again at connect time inside an undici dispatcher (connect.lookup), so a DNS server that
// answers differently the second time (rebinding) cannot steer the socket to a private IP.
// Every redirect hop goes through the same dispatcher.

const MAX_REDIRECTS = 4;
const TEXT_TYPES = /^(text\/html|application\/xhtml\+xml|text\/plain)\b/i;

function fail(status, message) { return Object.assign(new Error(message), { status, expose: true }); }

function ipv4Private(ip) {
  const [a, b, c] = ip.split('.').map(Number);
  return a === 0 || a === 10 || a === 127 || a >= 224
    || (a === 100 && b >= 64 && b <= 127)
    || (a === 169 && b === 254)
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168)
    || (a === 192 && b === 0 && (c === 0 || c === 2))
    || (a === 192 && b === 88 && c === 99)
    || (a === 198 && (b === 18 || b === 19))
    || (a === 198 && b === 51 && c === 100)
    || (a === 203 && b === 0 && c === 113);
}

// Expand any valid IPv6 text form (::, embedded dotted quad, zone id) to eight 16-bit groups.
function ipv6Groups(ip) {
  let s = ip.toLowerCase().split('%')[0];
  const dotted = /(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(s);
  if (dotted) {
    const [o1, o2, o3, o4] = dotted.slice(1).map(Number);
    s = `${s.slice(0, dotted.index)}${((o1 << 8) | o2).toString(16)}:${((o3 << 8) | o4).toString(16)}`;
  }
  const [head, rest] = s.split('::');
  const h = head ? head.split(':') : [];
  const t = rest ? rest.split(':') : [];
  const groups = rest === undefined ? h : [...h, ...Array(8 - h.length - t.length).fill('0'), ...t];
  return groups.map(g => parseInt(g, 16));
}

const v4of = (hi, lo) => `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;

// True when the address must not be fetched. IPv4 forms embedded in IPv6 (mapped, NAT64,
// 6to4) are unwrapped and judged as IPv4. Everything else must be global unicast (2000::/3)
// outside the special-purpose blocks, which rejects loopback, ULA, link-local, site-local
// (fec0::/10), multicast, unspecified, IPv4-compatible (::/96) and discard ranges.
export function isPrivateAddress(ip) {
  const v = net.isIP(ip);
  if (v === 4) return ipv4Private(ip);
  if (v !== 6) return true; // not an IP: treat as unsafe
  const g = ipv6Groups(ip);
  if (g.length !== 8 || g.some(Number.isNaN)) return true;
  const zero = (from, to) => g.slice(from, to).every(x => x === 0);
  if (zero(0, 5) && g[5] === 0xffff) return ipv4Private(v4of(g[6], g[7]));  // ::ffff:0:0/96 mapped
  if (g[0] === 0x64 && g[1] === 0xff9b) {
    return zero(2, 6) ? ipv4Private(v4of(g[6], g[7])) : true;               // 64:ff9b::/96 NAT64; 64:ff9b:1::/48 local-use
  }
  if (g[0] === 0x2002) return ipv4Private(v4of(g[1], g[2]));                 // 2002::/16 6to4
  if ((g[0] & 0xe000) !== 0x2000) return true;                               // outside 2000::/3
  if (g[0] === 0x2001 && g[1] < 0x200) return true;                          // 2001::/23 incl. Teredo
  if (g[0] === 0x2001 && g[1] === 0xdb8) return true;                        // documentation
  if (g[0] === 0x3fff && g[1] < 0x1000) return true;                         // documentation
  return false;
}

export function parsePublicUrl(raw) {
  let url;
  try { url = new URL(String(raw || '').trim()); } catch { throw fail(400, 'Enter a full http(s) URL.'); }
  if (!['http:', 'https:'].includes(url.protocol)) throw fail(400, 'Only http(s) URLs are supported.');
  if (url.username || url.password) throw fail(400, 'URLs with credentials are not allowed.');
  if (url.port && !['80', '443'].includes(url.port)) throw fail(400, 'Only the standard web ports are allowed.');
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || /\.(localhost|local|internal|lan|home|corp)$/.test(host) || host === 'metadata.google.internal') {
    throw fail(400, 'That host is not allowed.');
  }
  return { url, host };
}

export async function assertPublicHost(host, lookup = dnsLookup) {
  if (net.isIP(host)) {
    if (isPrivateAddress(host)) throw fail(400, 'That address is not allowed.');
    return;
  }
  let records;
  try { records = await lookup(host, { all: true }); } catch { throw fail(502, 'Could not resolve that host.'); }
  const list = Array.isArray(records) ? records : [records];
  if (!list.length || list.some(r => isPrivateAddress(r.address))) throw fail(400, 'That host resolves to a private address.');
}

// Connect-time check: net/undici call this for every hostname they connect to, including
// each redirect hop, with the addresses that will actually be dialed.
export function guardedLookup(lookup = dnsLookup) {
  return (hostname, options, callback) => {
    if (typeof options === 'function') { callback = options; options = {}; }
    Promise.resolve().then(() => lookup(hostname, { all: true })).then(records => {
      let list = (Array.isArray(records) ? records : [records]).filter(Boolean);
      if (!list.length || list.some(r => isPrivateAddress(r.address))) {
        throw Object.assign(new Error('Blocked: host resolves to a private address.'), { code: 'EPRIVATEADDR' });
      }
      if (options?.family === 4 || options?.family === 6) list = list.filter(r => r.family === options.family);
      if (!list.length) throw Object.assign(new Error('No usable address.'), { code: 'ENOTFOUND' });
      if (options?.all) callback(null, list.map(r => ({ address: r.address, family: r.family })));
      else callback(null, list[0].address, list[0].family);
    }).catch(err => callback(err));
  };
}

function createGuardedFetch(lookup) {
  const dispatcher = new Agent({ connect: { lookup: guardedLookup(lookup) } });
  return {
    fetchImpl: (url, init) => undiciFetch(url, { ...init, dispatcher }),
    close: () => dispatcher.destroy().catch(() => {}),
  };
}

async function readCapped(response, maxBytes) {
  const reader = response.body?.getReader?.();
  if (!reader) {
    const buf = Buffer.from(await response.arrayBuffer());
    return buf.subarray(0, maxBytes);
  }
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > maxBytes) {
      chunks.push(Buffer.from(value.subarray(0, value.length - (total - maxBytes))));
      await reader.cancel().catch(() => {});
      break;
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks);
}

const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&apos;': "'", '&nbsp;': ' ', '&mdash;': '-', '&ndash;': '-', '&rsquo;': "'", '&lsquo;': "'", '&ldquo;': '"', '&rdquo;': '"' };
const decode = s => s.replace(/&(?:#(\d+)|#x([0-9a-f]+)|[a-z]+);/gi, (m, d, h) => {
  if (d || h) { const n = d ? Number(d) : parseInt(h, 16); return n > 31 && n < 0x110000 ? String.fromCodePoint(n) : ' '; }
  return ENTITIES[m.toLowerCase()] ?? ' ';
});

function metaContent(html, ...names) {
  for (const name of names) {
    const re = new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]*>`, 'i');
    const tag = re.exec(html)?.[0];
    const content = tag && /content=["']([^"']*)["']/i.exec(tag)?.[1];
    if (content) return decode(content).trim();
  }
  return '';
}

export function extractPage(html, { maxChars = 12000 } = {}) {
  const title = metaContent(html, 'og:title', 'twitter:title') || decode(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] || '').replace(/\s+/g, ' ').trim();
  const description = metaContent(html, 'og:description', 'description', 'twitter:description');
  const siteName = metaContent(html, 'og:site_name');
  const body = (/<body[\s\S]*<\/body>/i.exec(html)?.[0] || html)
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|template|iframe|form|nav|footer|header)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(?:br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/section|\/article)\b[^>]*>/gi, '\n')
    .replace(/<\/t[dh]>/gi, ' ')
    .replace(/<[^>]+>/g, '');
  const text = decode(body).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').replace(/[ \t\f\v]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return { title: title.slice(0, 200), description: description.slice(0, 500), site_name: siteName.slice(0, 120), text: text.slice(0, maxChars), truncated: text.length > maxChars };
}

// `signal` is an overall deadline across every redirect hop and body read. `fetchImpl` is for
// tests; by default requests go through the connect-time-guarded undici dispatcher.
export async function fetchPage(rawUrl, { fetchImpl, lookup = dnsLookup, maxBytes = 1_500_000, timeoutMs = 12000, signal } = {}) {
  let { url, host } = parsePublicUrl(rawUrl);
  const guarded = fetchImpl ? null : createGuardedFetch(lookup);
  const doFetch = fetchImpl || guarded.fetchImpl;
  const tooSlow = () => fail(504, 'The page took too long to load.');
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if (signal?.aborted) throw tooSlow();
      await assertPublicHost(host, lookup);
      let response;
      try {
        response = await doFetch(url.href, {
          method: 'GET', redirect: 'manual',
          signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs),
          headers: { 'User-Agent': 'SATCOM-VideoDesk/1.0 (+https://satcom.conews.press)', Accept: 'text/html,application/xhtml+xml,text/plain;q=0.8' },
        });
      } catch { throw signal?.aborted ? tooSlow() : fail(502, 'Could not fetch that URL.'); }
      if (response.status >= 300 && response.status < 400 && response.headers.get('location')) {
        await response.body?.cancel?.().catch(() => {});
        if (hop === MAX_REDIRECTS) throw fail(502, 'Too many redirects.');
        ({ url, host } = parsePublicUrl(new URL(response.headers.get('location'), url).href));
        continue;
      }
      if (!response.ok) throw fail(502, `The page returned ${response.status}.`);
      const type = response.headers.get('content-type') || '';
      if (!TEXT_TYPES.test(type)) throw fail(415, 'That URL is not an HTML or text page.');
      let raw;
      try { raw = (await readCapped(response, maxBytes)).toString('utf8'); } catch { throw signal?.aborted ? tooSlow() : fail(502, 'Could not read that page.'); }
      const page = /text\/plain/i.test(type)
        ? { title: '', description: '', site_name: '', text: raw.slice(0, 12000), truncated: raw.length > 12000 }
        : extractPage(raw);
      if (!page.text && !page.title) throw fail(422, 'No readable text was found on that page.');
      return { url: url.href, host, ...page };
    }
    throw fail(502, 'Could not fetch that URL.');
  } finally {
    await guarded?.close();
  }
}
