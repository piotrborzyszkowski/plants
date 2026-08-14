/**
 * HTTP client for the billing API.
 *
 * The Plants v2 API has its own client in `src/api` — this one serves
 * `environment.api`, which is billing only. Every request goes through
 * `apiFetch` so that:
 *  - the base URL comes from a single place (`environment.api.baseUrl`),
 *    and an unconfigured one fails loudly instead of hitting a
 *    placeholder host,
 *  - the auth token (when present) is attached to ALL requests as a
 *    standard `Authorization: Bearer <token>` header,
 *  - errors are normalised into `ApiError`,
 *  - a 401 response triggers the global unauthorized handler (the
 *    AuthProvider uses it to sign the user out when a session expires).
 *
 * The token itself is owned by AuthContext, which pushes it here via
 * `setAuthToken` on sign-in / sign-out / session restore.
 */

import { environment } from '../config';

// ── Auth token holder ──────────────────────────────────────────────

let authToken: string | null = null;
let authTokenProvider: (() => Promise<string | null>) | null = null;
let onUnauthorized: (() => void) | null = null;
let onEntitlementRequired: (() => void) | null = null;

/** Set (or clear) the token attached to every subsequent request. */
export function setAuthToken(token: string | null): void {
  authToken = token;
}

/** Current token, or `null` when signed out. */
export function getAuthToken(): string | null {
  return authToken;
}

/**
 * Register a source of bearer tokens, used in preference to the static
 * token above.
 *
 * A Cognito access token lives for an hour and is rotated behind the
 * scenes, so a value captured at sign-in would go stale mid-session.
 * AuthContext registers `api.getAccessToken` here, which mints/refreshes
 * on demand and therefore always hands back a currently-valid token.
 * Pass `null` to fall back to `setAuthToken`.
 */
export function setAuthTokenProvider(
  provider: (() => Promise<string | null>) | null,
): void {
  authTokenProvider = provider;
}

/**
 * Register a handler invoked when the backend answers 401 — i.e. the
 * stored token is no longer valid. AuthContext uses this to clear the
 * session so the UI falls back to the signed-out state.
 */
export function setOnUnauthorized(handler: (() => void) | null): void {
  onUnauthorized = handler;
}

/**
 * Register a handler invoked when the backend rejects a request because
 * the user has no active subscription (403 from the entitlement
 * middleware). SubscriptionContext uses this to drop the locally cached
 * subscription so premium gates re-prompt.
 */
export function setOnEntitlementRequired(handler: (() => void) | null): void {
  onEntitlementRequired = handler;
}

/**
 * Error body the backend's entitlement middleware sends with 403:
 * `{ "error": "Not entitled to this product", "required": "plants" }`.
 *
 * Enforcement is off by default server-side (`ENFORCE_ENTITLEMENTS`), so
 * this is wired up ahead of being switched on. Any 403 carrying a
 * `required` product counts, so a new product name doesn't slip through
 * as a generic failure.
 */
const ENTITLEMENT_ERROR = 'Not entitled to this product';

// ── Error type ─────────────────────────────────────────────────────

export class ApiError extends Error {
  /** HTTP status code, or 0 for network-level failures. */
  readonly status: number;
  /** Parsed response body, if any. */
  readonly body: unknown;

  constructor(message: string, status: number, body?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

// ── Request helper ─────────────────────────────────────────────────

interface ApiFetchOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** JSON-serialisable request body. */
  body?: unknown;
  /** Extra headers merged over the defaults. */
  headers?: Record<string, string>;
}

/**
 * Perform an API request against `environment.api.baseUrl`.
 *
 * @param path Endpoint path starting with `/` (e.g. `/v1/auth/login`).
 * @returns Parsed JSON response body.
 * @throws ApiError on non-2xx responses or network failures.
 */
export async function apiFetch<T>(
  path: string,
  options: ApiFetchOptions = {},
): Promise<T> {
  const { method = 'GET', body, headers } = options;

  const requestHeaders: Record<string, string> = {
    Accept: 'application/json',
    ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...headers,
  };
  // A registered provider (Cognito) wins over the static token, and is
  // allowed to fail: a token we can't mint means the request goes out
  // unauthenticated and the server answers 401, which is the same path
  // an expired token would take.
  const token = authTokenProvider
    ? await authTokenProvider().catch(() => null)
    : authToken;
  if (token) {
    requestHeaders.Authorization = `Bearer ${token}`;
  }

  if (!environment.api.baseUrl) {
    throw new ApiError(
      'The billing API is not configured (EXPO_PUBLIC_BILLING_API_BASE_URL).',
      0,
    );
  }

  let response: Response;
  try {
    response = await fetch(`${environment.api.baseUrl}${path}`, {
      method,
      headers: requestHeaders,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (error) {
    throw new ApiError(
      'Network error — please check your connection and try again.',
      0,
    );
  }

  if (response.status === 401) {
    onUnauthorized?.();
    throw new ApiError('Your session has expired. Please sign in again.', 401);
  }

  let responseBody: unknown = null;
  const text = await response.text();
  if (text) {
    try {
      responseBody = JSON.parse(text);
    } catch {
      responseBody = text;
    }
  }

  if (!response.ok) {
    const errorBody = responseBody as {
      message?: string;
      error?: string;
      required?: string;
    } | null;

    // Entitlement middleware rejection → notify so cached subscription
    // state is dropped and premium gates re-prompt.
    if (
      response.status === 403 &&
      (errorBody?.error === ENTITLEMENT_ERROR || errorBody?.required)
    ) {
      onEntitlementRequired?.();
      throw new ApiError(
        'An active subscription is required for this feature.',
        403,
        responseBody,
      );
    }

    const message =
      errorBody?.message ??
      errorBody?.error ??
      `Request failed (${response.status}).`;
    throw new ApiError(message, response.status, responseBody);
  }

  return responseBody as T;
}
