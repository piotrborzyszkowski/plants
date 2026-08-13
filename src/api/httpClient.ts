/**
 * HTTP core for the Plants API.
 *
 * Applies the contract's global conventions in one place:
 * - JSON request/response bodies;
 * - `Authorization: Bearer <cognito-access-jwt>` on every call;
 * - a client-side timeout (short by default; `/v2/ai/*` passes its own,
 *   which the contract requires to be >= 60 s);
 * - the `{ "error": "..." }` envelope parsed into a typed `ApiError`
 *   (with `used`/`limit` on 429 and `required` on the entitlement 403);
 * - one refresh-and-replay on an unexpected 401;
 * - automatic retry with backoff for retryable failures (502 / network).
 */

import { apiConfig } from './config';
import { getAccessToken, refreshAccessToken } from './auth';
import { ApiError } from './errors';

export interface RequestOptions {
  /** Overrides the configured timeout (ms). */
  timeoutMs?: number;
  /** Retries after a retryable failure (502/network). Default 2. */
  retries?: number;
  /** Skip the Authorization header (only public endpoints allow this). */
  skipAuth?: boolean;
}

const RETRY_BACKOFF_MS = [1_000, 2_000, 4_000, 8_000];

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function requestOnce<T>(
  method: string,
  path: string,
  body: unknown,
  options: RequestOptions,
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (!options.skipAuth) {
    // Attach the token when a session exists; otherwise let the request
    // through unauthenticated — the server is the source of truth and
    // answers with the contract's 401 envelope (a local dev API may not
    // enforce auth at all).
    const token = await getAccessToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  const timeoutMs = options.timeoutMs ?? apiConfig.timeoutMs;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const url = `${apiConfig.baseUrl}${path}`;
  if (__DEV__) {
    console.log(`[api] ${method} ${url}`, { hasAuth: Boolean(headers.Authorization) });
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (err) {
    if (controller.signal.aborted) {
      if (__DEV__) console.warn(`[api] ${method} ${url} timed out after ${timeoutMs}ms`);
      throw new ApiError(0, `Request timed out after ${timeoutMs} ms`, { isTimeout: true });
    }
    if (__DEV__) console.error(`[api] ${method} ${url} failed:`, err);
    throw new ApiError(0, `Network request failed: ${String(err)}`);
  } finally {
    clearTimeout(timer);
  }

  if (__DEV__) {
    console.log(`[api] ${method} ${url} -> ${response.status}`);
  }

  const payload = (await response.json().catch(() => null)) as
    | (T & { error?: string; code?: string; used?: number; limit?: number; required?: string })
    | null;

  if (!response.ok) {
    throw new ApiError(
      response.status,
      payload?.error ?? `Request failed with status ${response.status}`,
      {
        used: payload?.used,
        limit: payload?.limit,
        code: payload?.code,
        required: payload?.required,
      },
    );
  }
  if (payload === null) {
    throw new ApiError(0, 'Invalid JSON in response body');
  }
  return payload;
}

async function request<T>(
  method: string,
  path: string,
  body: unknown,
  options: RequestOptions = {},
): Promise<T> {
  const retries = options.retries ?? 2;
  let attempt = 0;
  // A 401 buys exactly one extra attempt, and only after a refresh
  // actually produced a new token — otherwise a server that always 401s
  // would loop.
  let mayRetryAuth = !options.skipAuth;

  for (;;) {
    try {
      return await requestOnce<T>(method, path, body, options);
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;

      if (err.isAuthError && mayRetryAuth) {
        mayRetryAuth = false;
        // The token passed our local expiry check but the server
        // rejected it (clock skew, or revoked mid-session). Force a
        // refresh and replay once — this does not consume a backoff
        // attempt, since nothing was throttled or overloaded.
        const token = await refreshAccessToken().catch(() => null);
        if (token) continue;
        throw err;
      }

      if (!err.isRetryable || err.isTimeout || attempt >= retries) throw err;
      await delay(RETRY_BACKOFF_MS[Math.min(attempt, RETRY_BACKOFF_MS.length - 1)]);
      attempt++;
    }
  }
}

/** POST a JSON body and parse the JSON response. */
export function postJson<T>(
  path: string,
  body: unknown,
  options?: RequestOptions,
): Promise<T> {
  return request<T>('POST', path, body, options);
}

/** GET a JSON response. */
export function getJson<T>(path: string, options?: RequestOptions): Promise<T> {
  return request<T>('GET', path, undefined, options);
}

/** PATCH a partial body; the server merges it. */
export function patchJson<T>(
  path: string,
  body: unknown,
  options?: RequestOptions,
): Promise<T> {
  return request<T>('PATCH', path, body, options);
}
