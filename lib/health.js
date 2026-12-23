import { context } from './satcom-mcp.js';

export const HEALTH_VERSION = '1.4.0';

export function healthPayload() {
  return {
    ok: true,
    service: 'satcom-operations',
    version: HEALTH_VERSION,
    release: context.release,
    contextUpdated: context.updated,
    scope: 'public-read-only-context',
    upstreamChecks: false,
    runtime: 'vercel-next',
  };
}
