// Next.js middleware: Clerk allowlist for SATCOM operator pages.
// Public exceptions live in lib/clerk-gate.js. Fails closed without keys.
import { NextResponse } from 'next/server.js';
import { needsGate, checkRequest, denialResponse } from './lib/clerk-gate.js';

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:css|js|mjs|map|png|jpg|jpeg|gif|svg|ico|webp|woff2?|xml|webmanifest|mp4|webm|vtt)$).*)',
  ],
};

export default async function middleware(request) {
  const url = new URL(request.url);
  const host = request.headers.get('host') || url.hostname;
  if (!needsGate(host, url.pathname)) return NextResponse.next();
  let result;
  try {
    result = await checkRequest(request);
  } catch (err) {
    console.error('SATCOM Clerk middleware error:', err && err.message);
    result = { kind: 'signed-out' };
  }
  const denial = denialResponse(result, request);
  if (denial) {
    // Next.js middleware rejects relative Location headers (Invalid URL), so make sign-in redirects absolute.
    const location = denial.headers.get('location');
    if (location && location.startsWith('/')) {
      const res = NextResponse.redirect(new URL(location, request.url), denial.status);
      res.headers.set('Cache-Control', 'no-store');
      return res;
    }
    return denial;
  }
  return NextResponse.next({ headers: { 'Cache-Control': 'private, no-store' } });
}
