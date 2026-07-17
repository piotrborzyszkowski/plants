/**
 * Plants API — client configuration.
 *
 * Values are read from Expo public environment variables
 * (`EXPO_PUBLIC_*`, inlined at build time) with local-development
 * defaults. See `.env.example` in the repo root.
 *
 * Base URL rules (per the API contract):
 * - Through the public gateway the service lives under a `/plants`
 *   prefix (stripped before it reaches the service):
 *     EXPO_PUBLIC_API_BASE_URL=https://<api-host>/plants
 * - Talking to the service directly (local dev), drop the prefix:
 *     EXPO_PUBLIC_API_BASE_URL=http://localhost:3002
 *
 * Endpoint paths (e.g. `/v2/ai/identify`) are appended to this base URL.
 */

const env: Record<string, string | undefined> =
  typeof process !== 'undefined' && process.env ? process.env : {};

export interface CognitoConfig {
  /** AWS region of the user pool, e.g. "us-east-1". */
  region: string;
  /** Cognito user pool id — same pool as the rest of the plants v2 API. */
  userPoolId: string;
  /** Cognito app client id (must allow USER_PASSWORD_AUTH for the built-in sign-in flow). */
  clientId: string;
}

export interface ApiConfig {
  /** Base URL without a trailing slash; endpoint paths are appended to it. */
  baseUrl: string;
  cognito: CognitoConfig;
  /**
   * HTTP timeout in ms. AI calls usually take a few seconds but can take
   * tens of seconds — the contract requires a client timeout of >= 60 s.
   */
  timeoutMs: number;
  /** BCP-47-ish locale sent with every request; server default is "en". */
  locale: string;
}

function stripTrailingSlash(url: string): string {
  return url.endsWith('/') ? url.slice(0, -1) : url;
}

export const apiConfig: ApiConfig = {
  baseUrl: stripTrailingSlash(
    env.EXPO_PUBLIC_API_BASE_URL ?? 'http://localhost:3002',
  ),
  cognito: {
    region: env.EXPO_PUBLIC_COGNITO_REGION ?? 'us-east-1',
    userPoolId: env.EXPO_PUBLIC_COGNITO_USER_POOL_ID ?? '',
    clientId: env.EXPO_PUBLIC_COGNITO_CLIENT_ID ?? '',
  },
  timeoutMs: Number(env.EXPO_PUBLIC_API_TIMEOUT_MS) || 90_000,
  locale: env.EXPO_PUBLIC_API_LOCALE ?? 'en',
};
