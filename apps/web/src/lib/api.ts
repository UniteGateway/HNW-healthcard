export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public body: Record<string, unknown> & {
      issues?: Array<{ path: string; message: string }>;
      gaps?: Array<{ code: string; label: string; party: string; note?: string }>;
      reasons?: string[];
      problems?: string[];
      missing?: string[];
    },
  ) {
    super(message);
  }
}

export async function api<T = unknown>(path: string, init: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: init.method ?? (init.body !== undefined ? 'POST' : 'GET'),
    headers: init.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    credentials: 'include',
    signal: init.signal,
  });
  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      // A text or HTML page instead of JSON means the request never reached the HNW server (not configured,
      // asleep or restarting) — say so plainly rather than showing a parser error.
      throw new ApiError('HNW’s server isn’t responding right now. If the demo server was asleep, wait about a minute and tap Try again.', res.status || 503, {});
    }
  }
  if (!res.ok) {
    const body = (data ?? {}) as ApiError['body'];
    let msg = typeof body.message === 'string' ? body.message : Array.isArray(body.message) ? body.message.join(', ') : res.statusText;
    if (body.issues?.length) msg += ': ' + body.issues.map((i) => `${i.path ? i.path + ' — ' : ''}${i.message}`).join('; ');
    if (body.reasons?.length) msg += ': ' + body.reasons.join(' ');
    if (body.problems?.length) msg += ': ' + body.problems.join('; ');
    if (body.missing?.length) msg += ': ' + body.missing.join(', ');
    throw new ApiError(msg, res.status, body);
  }
  return data as T;
}

export const qs = (o: Record<string, unknown>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
};
