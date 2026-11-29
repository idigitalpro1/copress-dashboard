// Next.js middleware: Clerk allowlist for SATCOM operator pages.
// Public exceptions live in lib/clerk-gate.js. Fails closed without keys.
import { NextResponse } from 'next/server.js';
import { needsGate, checkRequest, denialResponse } from './lib/clerk-gate.js';

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:css|js|mjs|map|png|jpg|jpeg|gif|svg|ico|webp|woff2?|txt|md|json|xml|webmanifest|mp4|webm|vtt)$).*)',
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
  if (denial) return denial;
  return NextResponse.next({ headers: { 'Cache-Control': 'private, no-store' } });
}
