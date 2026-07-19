/**
 * HTTP core for the Plants API.
 *
 * Applies the contract's global conventions in one place:
 * - JSON request/response bodies;
 * - `Authorization: Bearer <cognito-access-jwt>` on every call;
 * - a client-side timeout of >= 60 s (AI calls can take tens of seconds);
 * - the `{ "error": "..." }` envelope parsed into a typed `ApiError`
 *   (with `used`/`limit` on 429);
 * - automatic retry with backoff for retryable failures (502 / network).
 */

import { apiConfig } from './config';
import { getAccessToken } from './auth';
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

  let response: Response;
  try {
    response = await fetch(`${apiConfig.baseUrl}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (err) {
    if (controller.signal.aborted) {
      throw new ApiError(0, `Request timed out after ${timeoutMs} ms`, { isTimeout: true });
    }
    throw new ApiError(0, `Network request failed: ${String(err)}`);
  } finally {
    clearTimeout(timer);
  }

  const payload = (await response.json().catch(() => null)) as
    | (T & { error?: string; used?: number; limit?: number })
    | null;

  if (!response.ok) {
    throw new ApiError(
      response.status,
      payload?.error ?? `Request failed with status ${response.status}`,
      { used: payload?.used, limit: payload?.limit },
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

  for (let attempt = 0; ; attempt++) {
    try {
      return await requestOnce<T>(method, path, body, options);
    } catch (err) {
      const retryable =
        err instanceof ApiError && err.isRetryable && !err.isTimeout;
      if (!retryable || attempt >= retries) throw err;
      await delay(RETRY_BACKOFF_MS[Math.min(attempt, RETRY_BACKOFF_MS.length - 1)]);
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
