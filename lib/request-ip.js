// Platform-set client IP. Do not use the leftmost X-Forwarded-For hop:
// Vercel appends the observed peer, so index 0 can be client-supplied.
export function platformClientIp(req) {
  const headers = req?.headers || {};
  const vercel = firstHop(headers['x-vercel-forwarded-for']);
  if (vercel) return vercel;
  const real = String(headers['x-real-ip'] || '').trim();
  if (real) return real;
  const forwarded = hops(headers['x-forwarded-for']);
  if (forwarded.length) return forwarded[forwarded.length - 1];
  return String(req?.socket?.remoteAddress || 'unknown');
}

function hops(value) {
  return String(value || '').split(',').map(s => s.trim()).filter(Boolean);
}

function firstHop(value) {
  return hops(value)[0] || '';
}
