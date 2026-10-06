import { redact, providerError } from './redact.js';

const defaultSleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function retryable(status) {
  return status === 429 || (status >= 500 && status <= 599);
}

function backoffSeconds(registry, workload, attempt, retryAfter) {
  const spec = registry.retry || {};
  const table = spec.copyBackoffSeconds;
  const seconds = Number(table?.[attempt - 1]) || 2 ** attempt;
  const header = retryAfter && /^\d+$/.test(String(retryAfter)) ? Number(retryAfter) : 0;
  return Math.max(seconds, header);
}

export async function geminiFetch({
  fetchImpl, env, registry, workload, key, method, url, body,
  timeoutMs = 55000, sleep = defaultSleep, signal,
} = {}) {
  const maxRetries = Number.isFinite(Number(registry.retry?.maxRetries))
    ? Number(registry.retry.maxRetries)
    : 3;
  let attempt = 0;
  while (true) {
    let response;
    try {
      const headers = { 'x-goog-api-key': key };
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      response = await fetchImpl(url, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: signal || AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      throw providerError('Gemini', 0, env, error?.message || 'network error');
    }
    if (response.status < 400) return response;
    const text = await response.text().catch(() => '');
    if (retryable(response.status) && attempt < maxRetries) {
      attempt += 1;
      const wait = backoffSeconds(registry, workload, attempt, response.headers.get('retry-after'));
      // Never back off past the caller's deadline: give up as soon as it fires.
      let onAbort;
      const aborted = signal ? new Promise((_, reject) => {
        onAbort = () => reject(providerError('Gemini', 0, env, 'deadline reached'));
        if (signal.aborted) onAbort(); else signal.addEventListener('abort', onAbort, { once: true });
      }) : null;
      try { await (aborted ? Promise.race([sleep(wait * 1000), aborted]) : sleep(wait * 1000)); }
      finally { if (onAbort) signal.removeEventListener('abort', onAbort); }
      continue;
    }
    throw providerError('Gemini', response.status, env, redact(text, env).slice(0, 4000));
  }
}
