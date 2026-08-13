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

import Constants from 'expo-constants';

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
   * Default HTTP timeout in ms, used by auth and CRUD calls. Kept short:
   * these are quick, and a slow one should surface as a failure the user
   * can retry rather than a minute of spinner.
   */
  timeoutMs: number;
  /**
   * Timeout for the `/v2/ai/*` routes, which usually take a few seconds
   * but can take tens of seconds. The contract requires >= 60 s, so
   * that is enforced as a floor whatever the environment asks for.
   */
  aiTimeoutMs: number;
  /** BCP-47-ish locale sent with every request; server default is "en". */
  locale: string;
  /**
   * Development-only bearer token sent instead of the Cognito session
   * (useful for testing against a local API before the app has a login
   * flow — e.g. a token fetched with the AWS CLI). Never set in prod.
   */
  devBearerToken: string | null;
}

/** The AI contract's required minimum client timeout. */
const MIN_AI_TIMEOUT_MS = 60_000;

function stripTrailingSlash(url: string): string {
  return url.endsWith('/') ? url.slice(0, -1) : url;
}

/**
 * In development, "localhost" in the configured base URL refers to the
 * machine running the API — but on a phone or emulator it would resolve
 * to the device itself. The Expo dev client knows which host serves the
 * JS bundle (`hostUri`, e.g. "192.168.1.10:8081"), which is that same
 * machine, so swap the hostname while keeping the configured port.
 */
function rewriteLocalhostForDevice(url: string): string {
  if (!__DEV__) return url;
  const devHost = Constants.expoConfig?.hostUri?.split(':')[0];
  if (!devHost || devHost === 'localhost' || devHost === '127.0.0.1') {
    return url;
  }
  return url.replace(/^(https?:\/\/)(localhost|127\.0\.0\.1)(?=[:/]|$)/, `$1${devHost}`);
}

export const apiConfig: ApiConfig = {
  baseUrl: rewriteLocalhostForDevice(
    stripTrailingSlash(env.EXPO_PUBLIC_API_BASE_URL ?? 'http://localhost:3002'),
  ),
  cognito: {
    region: env.EXPO_PUBLIC_COGNITO_REGION ?? 'us-east-1',
    userPoolId: env.EXPO_PUBLIC_COGNITO_USER_POOL_ID ?? '',
    clientId: env.EXPO_PUBLIC_COGNITO_CLIENT_ID ?? '',
  },
  timeoutMs: Number(env.EXPO_PUBLIC_API_TIMEOUT_DEFAULT_MS) || 15_000,
  aiTimeoutMs: Math.max(
    Number(env.EXPO_PUBLIC_API_TIMEOUT_MS) || 90_000,
    MIN_AI_TIMEOUT_MS,
  ),
  locale: env.EXPO_PUBLIC_API_LOCALE ?? 'en',
  devBearerToken: (__DEV__ && env.EXPO_PUBLIC_DEV_BEARER_TOKEN) || null,
};

if (__DEV__) {
  console.log('[api/config] resolved apiConfig:', {
    baseUrl: apiConfig.baseUrl,
    rawEnvBaseUrl: env.EXPO_PUBLIC_API_BASE_URL,
    hostUri: Constants.expoConfig?.hostUri,
    cognitoUserPoolId: apiConfig.cognito.userPoolId || '(empty — falls back to simulated local accounts)',
    cognitoClientId: apiConfig.cognito.clientId || '(empty — falls back to simulated local accounts)',
    hasDevBearerToken: Boolean(apiConfig.devBearerToken),
  });
}
