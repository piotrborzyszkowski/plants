/**
 * Cognito authentication for the Plants API.
 *
 * Every v2 endpoint (except /health and /metrics) requires a Cognito
 * **access token** (not an ID token — the server verifies `tokenUse:
 * 'access'`), sent as `Authorization: Bearer <jwt>`.
 *
 * This module talks to the Cognito IdP REST endpoint directly (no SDK
 * dependency) using the USER_PASSWORD_AUTH flow, which must be enabled
 * on the configured app client. Tokens are persisted in AsyncStorage and
 * refreshed automatically via REFRESH_TOKEN_AUTH shortly before expiry.
 *
 * If the app later adopts a full auth library (e.g. Amplify), plug it in
 * with `setTokenProvider` — the API client only ever calls
 * `getAccessToken()`.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiConfig } from './config';
import { ApiError } from './errors';

const STORAGE_KEY = '@plantera/auth_tokens';

/** Refresh the access token when it expires within this window. */
const EXPIRY_MARGIN_MS = 60_000;

interface StoredTokens {
  accessToken: string;
  refreshToken: string | null;
  /** Epoch ms after which `accessToken` is no longer valid. */
  expiresAt: number;
}

/** Optional external source of access tokens (e.g. Amplify). */
export type TokenProvider = () => Promise<string | null>;

let customTokenProvider: TokenProvider | null = null;
let cachedTokens: StoredTokens | null = null;
let refreshInFlight: Promise<StoredTokens | null> | null = null;

/**
 * Override the built-in username/password flow with an external token
 * source. Pass `null` to restore the built-in flow.
 */
export function setTokenProvider(provider: TokenProvider | null): void {
  customTokenProvider = provider;
}

// ── Cognito IdP calls ──────────────────────────────────────────────

interface CognitoAuthResult {
  AccessToken: string;
  ExpiresIn: number;
  RefreshToken?: string;
}

async function cognitoInitiateAuth(
  authFlow: 'USER_PASSWORD_AUTH' | 'REFRESH_TOKEN_AUTH',
  authParameters: Record<string, string>,
): Promise<CognitoAuthResult> {
  const { region, clientId } = apiConfig.cognito;
  if (!clientId) {
    throw new ApiError(
      401,
      'Cognito is not configured (EXPO_PUBLIC_COGNITO_CLIENT_ID is missing)',
    );
  }

  let response: Response;
  try {
    response = await fetch(`https://cognito-idp.${region}.amazonaws.com/`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-amz-json-1.1',
        'X-Amz-Target': 'AWSCognitoIdentityProviderService.InitiateAuth',
      },
      body: JSON.stringify({
        AuthFlow: authFlow,
        ClientId: clientId,
        AuthParameters: authParameters,
      }),
    });
  } catch (err) {
    throw new ApiError(0, `Could not reach the authentication service: ${String(err)}`);
  }

  const payload = (await response.json().catch(() => ({}))) as {
    AuthenticationResult?: CognitoAuthResult;
    ChallengeName?: string;
    message?: string;
    __type?: string;
  };

  if (!response.ok) {
    throw new ApiError(401, payload.message ?? payload.__type ?? 'Authentication failed');
  }
  if (!payload.AuthenticationResult) {
    // e.g. NEW_PASSWORD_REQUIRED / MFA challenges — not handled by this
    // minimal client; surface it clearly instead of failing silently.
    throw new ApiError(
      401,
      `Authentication requires an unsupported challenge: ${payload.ChallengeName ?? 'unknown'}`,
    );
  }
  return payload.AuthenticationResult;
}

// ── Token persistence ──────────────────────────────────────────────

async function loadTokens(): Promise<StoredTokens | null> {
  if (cachedTokens) return cachedTokens;
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    cachedTokens = raw ? (JSON.parse(raw) as StoredTokens) : null;
  } catch {
    cachedTokens = null;
  }
  return cachedTokens;
}

async function saveTokens(tokens: StoredTokens | null): Promise<void> {
  cachedTokens = tokens;
  try {
    if (tokens) {
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(tokens));
    } else {
      await AsyncStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Persistence is best-effort; the in-memory copy still works.
  }
}

function toStoredTokens(
  result: CognitoAuthResult,
  previousRefreshToken: string | null,
): StoredTokens {
  return {
    accessToken: result.AccessToken,
    // REFRESH_TOKEN_AUTH does not return a new refresh token; keep the old one.
    refreshToken: result.RefreshToken ?? previousRefreshToken,
    expiresAt: Date.now() + result.ExpiresIn * 1000,
  };
}

// ── Public API ─────────────────────────────────────────────────────

/**
 * Sign in with Cognito username/email + password and persist the tokens.
 */
export async function signIn(username: string, password: string): Promise<void> {
  const result = await cognitoInitiateAuth('USER_PASSWORD_AUTH', {
    USERNAME: username,
    PASSWORD: password,
  });
  await saveTokens(toStoredTokens(result, null));
}

/** Clear all stored tokens. */
export async function signOut(): Promise<void> {
  await saveTokens(null);
}

/** True when a (possibly expired but refreshable) session exists. */
export async function isSignedIn(): Promise<boolean> {
  if (customTokenProvider) return (await customTokenProvider()) != null;
  if (apiConfig.devBearerToken) return true;
  return (await loadTokens()) != null;
}

async function refreshTokens(tokens: StoredTokens): Promise<StoredTokens | null> {
  if (!tokens.refreshToken) return null;
  try {
    const result = await cognitoInitiateAuth('REFRESH_TOKEN_AUTH', {
      REFRESH_TOKEN: tokens.refreshToken,
    });
    const next = toStoredTokens(result, tokens.refreshToken);
    await saveTokens(next);
    return next;
  } catch (err) {
    // A network hiccup shouldn't destroy the session; only drop tokens
    // when Cognito actually rejected the refresh token.
    if (err instanceof ApiError && err.status === 401) {
      await saveTokens(null);
    }
    return null;
  }
}

/**
 * Return a valid Cognito access token, refreshing it if needed, or `null`
 * when the user is not signed in.
 */
export async function getAccessToken(): Promise<string | null> {
  if (customTokenProvider) return customTokenProvider();
  if (apiConfig.devBearerToken) return apiConfig.devBearerToken;

  const tokens = await loadTokens();
  if (!tokens) return null;

  if (Date.now() < tokens.expiresAt - EXPIRY_MARGIN_MS) {
    return tokens.accessToken;
  }

  // Deduplicate concurrent refreshes.
  if (!refreshInFlight) {
    refreshInFlight = refreshTokens(tokens).finally(() => {
      refreshInFlight = null;
    });
  }
  const refreshed = await refreshInFlight;
  return refreshed?.accessToken ?? null;
}
