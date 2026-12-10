export interface FieldError {
  field: string;
  message: string;
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly requestId: string;
  public readonly details?: FieldError[];

  constructor(
    status: number,
    code: string,
    message: string,
    requestId: string,
    details?: FieldError[],
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.requestId = requestId;
    this.details = details;
  }
}

export interface ApiSuccess<T> {
  data: T;
  meta?: {
    page?: number;
    pageSize?: number;
    total?: number;
    [key: string]: unknown;
  };
}

let accessToken: string | null = null;
let refreshInFlight: Promise<string | null> | null = null;
let onAuthExpired: (() => void) | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function setAuthExpiredHandler(cb: (() => void) | null): void {
  onAuthExpired = cb;
}

/**
 * Single-flight silent refresh (DD-05): concurrent 401s share one POST /api/auth/refresh call.
 */
export async function silentRefresh(): Promise<string | null> {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const res = await fetch('/api/auth/refresh', {
          method: 'POST',
          credentials: 'include',
        });
        if (!res.ok) {
          accessToken = null;
          return null;
        }
        const json = (await res.json()) as ApiSuccess<{ accessToken: string }>;
        accessToken = json.data.accessToken;
        return accessToken;
      } catch {
        accessToken = null;
        return null;
      } finally {
        refreshInFlight = null;
      }
    })();
  }
  return refreshInFlight;
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
  skipAuthRetry?: boolean;
}

export async function apiRequest<T>(
  path: string,
  opts: RequestOptions = {},
): Promise<ApiSuccess<T>> {
  const exec = async (token: string | null) => {
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';

    return fetch(path, {
      method: opts.method ?? 'GET',
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      credentials: 'include',
      signal: opts.signal,
    });
  };

  let res = await exec(accessToken);

  if (res.status === 401 && !opts.skipAuthRetry && !path.startsWith('/api/auth/')) {
    const nextToken = await silentRefresh();
    if (nextToken) {
      res = await exec(nextToken);
    } else if (onAuthExpired) {
      onAuthExpired();
    }
  }

  const requestId = res.headers.get('x-request-id') ?? 'unknown';
  let parsed: unknown = null;
  try {
    parsed = await res.json();
  } catch {
    // Non-JSON response
  }

  if (!res.ok) {
    const errObj = (parsed as { error?: { code?: string; message?: string; requestId?: string; details?: FieldError[] } })?.error;
    throw new ApiError(
      res.status,
      errObj?.code ?? `HTTP_${res.status}`,
      errObj?.message ?? res.statusText ?? 'Request failed',
      errObj?.requestId ?? requestId,
      errObj?.details,
    );
  }

  return parsed as ApiSuccess<T>;
}

/**
 * Cancellable CSV download (DD-16 / FR38).
 */
export async function downloadCsv(
  path: string,
  filename: string,
  signal: AbortSignal,
): Promise<void> {
  const headers: Record<string, string> = {};
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  const res = await fetch(path, {
    method: 'GET',
    headers,
    credentials: 'include',
    signal,
  });

  if (!res.ok) {
    const requestId = res.headers.get('x-request-id') ?? 'unknown';
    throw new ApiError(res.status, 'EXPORT_FAILED', 'Failed to export CSV', requestId);
  }

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
