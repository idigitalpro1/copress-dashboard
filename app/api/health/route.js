import { healthPayload } from '../../../lib/health.js';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function healthResponse() {
  return Response.json(healthPayload(), {
    headers: { 'Cache-Control': 'no-store' },
  });
}

export function GET() {
  return healthResponse();
}

export function HEAD() {
  return healthResponse();
}
