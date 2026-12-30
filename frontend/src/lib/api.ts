/**
 * Typed fetch wrapper for the CRM API.
 * - Same-origin requests (/api/v1 is proxied by Next.js) with httpOnly cookies.
 * - Sends the client header the API requires for CSRF protection.
 * - On 401 it refreshes the session once (shared across parallel requests) and retries.
 */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export type QueryParams = Record<string, string | number | boolean | null | undefined>;

const BASE = '/api/v1';
const CLIENT_HEADER = { 'x-ee-client': 'web' };
const NO_REFRESH = ['/auth/login', '/auth/refresh', '/auth/logout'];

let refreshInFlight: Promise<boolean> | null = null;

function refreshSession(): Promise<boolean> {
  refreshInFlight ??= fetch(`${BASE}/auth/refresh`, {
    method: 'POST',
    headers: CLIENT_HEADER,
    credentials: 'same-origin',
  })
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => {
      // allow the next expiry cycle to refresh again
      setTimeout(() => (refreshInFlight = null), 0);
    });
  return refreshInFlight;
}

export function toQueryString(params?: QueryParams): string {
  if (!params) return '';
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

function redirectToLogin(): void {
  if (typeof window === 'undefined' || window.location.pathname.startsWith('/login')) return;
  const next = encodeURIComponent(window.location.pathname + window.location.search);
  // Full reload on purpose: it drops every cached query from the ended session.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- runs outside React
  window.location.assign(`/login?next=${next}`);
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  query?: QueryParams;
}

async function send(path: string, opts: RequestOptions): Promise<Response> {
  const doFetch = () =>
    fetch(`${BASE}${path}${toQueryString(opts.query)}`, {
      method: opts.method ?? 'GET',
      headers: {
        ...CLIENT_HEADER,
        ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      credentials: 'same-origin',
    });

  let res = await doFetch();
  if (res.status === 401 && !NO_REFRESH.some((p) => path.startsWith(p))) {
    if (await refreshSession()) res = await doFetch();
    else redirectToLogin();
  }
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as {
      message?: string | string[];
      code?: string;
      details?: unknown;
    };
    const message = Array.isArray(data.message) ? data.message[0] : (data.message ?? res.statusText);
    if (res.status === 403 && data.code === 'PASSWORD_CHANGE_REQUIRED' && typeof window !== 'undefined') {
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- runs outside React
      window.location.assign('/change-password');
    }
    throw new ApiError(res.status, message || 'Request failed', data.code, data.details);
  }
  return res;
}

export async function api<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const res = await send(path, opts);
  if (res.status === 204) return undefined as T;
  const type = res.headers.get('content-type') ?? '';
  return (type.includes('application/json') ? res.json() : res.text()) as Promise<T>;
}

/** Download a file (e.g. CSV export) through the authenticated API. */
export async function downloadFile(
  path: string,
  query: QueryParams | undefined,
  fallbackName: string,
): Promise<void> {
  const res = await send(path, { query });
  const blob = await res.blob();
  const disposition = res.headers.get('content-disposition') ?? '';
  const name = /filename="?([^"]+)"?/.exec(disposition)?.[1] ?? fallbackName;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function errorMessage(err: unknown, fallback = 'Something went wrong'): string {
  if (err instanceof ApiError || err instanceof Error) return err.message || fallback;
  return fallback;
}
