export function bridgePath(parts, method) {
  if (!Array.isArray(parts)) return null;
  if (method === 'GET' && parts.length === 1 && ['health', 'models', 'jobs'].includes(parts[0])) return `/${parts[0]}`;
  if (method === 'POST' && parts.join('/') === 'crew/run') return '/crew/run';
  if (method === 'GET' && parts.length === 3 && parts[0] === 'crew' && ['status', 'result'].includes(parts[1]) && /^[a-zA-Z0-9_-]{1,64}$/.test(parts[2])) {
    return `/crew/${parts[1]}/${parts[2]}`;
  }
  return null;
}

export function createHermesHandler({ authorize = async (_req, res) => { res.status(503).json({ error: 'Hermes authorization unavailable' }); return false; }, fetcher = fetch, env = process.env } = {}) {
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    if (!await authorize(req, res)) return;
    const path = bridgePath(req.query.path, req.method);
    if (!path) { res.status(404).json({ error: 'Hermes route not found' }); return; }
    const token = env.HERMES_BRIDGE_TOKEN;
    if (!token) { res.status(503).json({ error: 'Hermes bridge credential is not configured' }); return; }
    const base = (env.HERMES_BRIDGE_URL || 'http://127.0.0.1:8793').replace(/\/+$/, '');
    try {
      const upstream = await fetcher(base + path, {
        method: req.method,
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}`, ...(req.method === 'POST' ? { 'Content-Type': 'application/json' } : {}) },
        ...(req.method === 'POST' ? { body: JSON.stringify(req.body || {}) } : {}),
        signal: AbortSignal.timeout(30000),
      });
      const body = await upstream.text();
      res.status(upstream.status);
      res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/json');
      res.end(body);
    } catch {
      res.status(502).json({ error: 'Hermes bridge unavailable' });
    }
  };
}
