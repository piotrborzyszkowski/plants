/**
 * Typed error for all Plants API calls.
 *
 * The server's error envelope is always `{ "error": "<message>" }`;
 * a 429 additionally carries `used` / `limit` for the daily AI quota.
 * Network failures and client-side timeouts are reported with `status: 0`.
 */

export class ApiError extends Error {
  /** HTTP status code, or 0 for network errors / timeouts. */
  readonly status: number;
  /** Calls used today — present on 429 responses. */
  readonly used?: number;
  /** Daily quota limit — present on 429 responses. */
  readonly limit?: number;
  /** True when the request was aborted by the client-side timeout. */
  readonly isTimeout: boolean;
  /**
   * Machine-readable cause, when the failure has one. Auth calls carry
   * the Cognito exception name here (e.g. "UserNotConfirmedException"),
   * so callers can branch on the case without matching on `message`.
   */
  readonly code?: string;

  constructor(
    status: number,
    message: string,
    options?: {
      used?: number;
      limit?: number;
      isTimeout?: boolean;
      code?: string;
    },
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.used = options?.used;
    this.limit = options?.limit;
    this.isTimeout = options?.isTimeout ?? false;
    this.code = options?.code;
  }

  /** 401 — missing/invalid token; the user needs to (re-)authenticate. */
  get isAuthError(): boolean {
    return this.status === 401;
  }

  /** 429 — daily AI quota exceeded ("come back tomorrow" / upsell). */
  get isQuotaExceeded(): boolean {
    return this.status === 429;
  }

  /** 422 — the model refused; suggest trying a different photo/wording. */
  get isModelRefusal(): boolean {
    return this.status === 422;
  }

  /** 413 — request body over 15 MB; shrink the payload. */
  get isPayloadTooLarge(): boolean {
    return this.status === 413;
  }

  /** 502 / network / timeout — safe to retry with backoff. */
  get isRetryable(): boolean {
    return this.status === 502 || this.status === 0;
  }
}
