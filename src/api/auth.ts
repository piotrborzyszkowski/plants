/**
 * Cognito authentication for the Plants API.
 *
 * Every v2 endpoint requires a Cognito **access token** (not an ID
 * token — the server verifies the signature against the pool's JWKS and
 * reads `sub` as the user id), sent as `Authorization: Bearer <jwt>`.
 *
 * This module owns the whole account lifecycle and the stored session:
 *
 *   register → `signUp` → `confirmSignUp` (emailed code) → `signIn`
 *   forgot   → `forgotPassword` → `confirmForgotPassword` → `signIn`
 *
 * Sign-in uses the USER_PASSWORD_AUTH flow, which must be enabled on
 * the configured app client. Tokens are persisted in AsyncStorage and
 * refreshed automatically via REFRESH_TOKEN_AUTH shortly before expiry,
 * so a signed-in user stays signed in until the refresh token expires
 * (30 days by default) or they sign out.
 *
 * If the app later adopts a full auth library (e.g. Amplify), plug it in
 * with `setTokenProvider` — the API client only ever calls
 * `getAccessToken()`.
 */

import { apiConfig } from './config';
import { ApiError } from './errors';
import {
  cognitoRequest,
  isCognitoConfigured,
  normaliseUsername,
  type CodeDeliveryDetails,
} from './cognitoClient';
import {
  clearTokens,
  readTokens,
  writeTokens,
  type StoredTokens,
} from './tokenStore';

/** Refresh the access token when it expires within this window. */
const EXPIRY_MARGIN_MS = 60_000;

/** Optional external source of access tokens (e.g. Amplify). */
export type TokenProvider = () => Promise<string | null>;

/** The signed-in user, read from the ID token's claims. */
export interface AuthIdentity {
  /** Cognito `sub` — the same id the API stores rows against. */
  id: string;
  email: string;
  /** The `name` attribute, when one was set at sign-up. */
  name?: string;
}

/** Outcome of `signUp`. */
export interface SignUpResult {
  /**
   * True when the pool auto-confirms users; the caller can sign in
   * straight away. False (the default pool behaviour) means a code was
   * emailed and `confirmSignUp` must run first.
   */
  userConfirmed: boolean;
  /** Masked address the code went to, e.g. "j***@example.com". */
  codeDeliveredTo?: string;
}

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

export { isCognitoConfigured };

// ── Cognito auth flows ─────────────────────────────────────────────

interface CognitoAuthResult {
  AccessToken: string;
  IdToken?: string;
  ExpiresIn: number;
  RefreshToken?: string;
}

async function initiateAuth(
  authFlow: 'USER_PASSWORD_AUTH' | 'REFRESH_TOKEN_AUTH',
  authParameters: Record<string, string>,
): Promise<CognitoAuthResult> {
  const payload = await cognitoRequest<{
    AuthenticationResult?: CognitoAuthResult;
    ChallengeName?: string;
  }>('InitiateAuth', { AuthFlow: authFlow, AuthParameters: authParameters });

  if (!payload.AuthenticationResult) {
    // e.g. NEW_PASSWORD_REQUIRED / MFA challenges — not handled by this
    // minimal client; surface it clearly instead of failing silently.
    throw new ApiError(
      401,
      `Authentication requires an unsupported challenge: ${payload.ChallengeName ?? 'unknown'}`,
      { code: payload.ChallengeName },
    );
  }
  return payload.AuthenticationResult;
}

// ── Token persistence ──────────────────────────────────────────────

async function loadTokens(): Promise<StoredTokens | null> {
  if (cachedTokens) return cachedTokens;
  cachedTokens = await readTokens();
  return cachedTokens;
}

async function saveTokens(tokens: StoredTokens | null): Promise<void> {
  cachedTokens = tokens;
  try {
    if (tokens) {
      await writeTokens(tokens);
    } else {
      await clearTokens();
    }
  } catch {
    // Persistence is best-effort; the in-memory copy still works.
  }
}

function toStoredTokens(
  result: CognitoAuthResult,
  previous: StoredTokens | null,
): StoredTokens {
  return {
    accessToken: result.AccessToken,
    // REFRESH_TOKEN_AUTH returns a fresh ID token but no new refresh
    // token; keep whatever we already hold for the missing pieces.
    idToken: result.IdToken ?? previous?.idToken ?? null,
    refreshToken: result.RefreshToken ?? previous?.refreshToken ?? null,
    expiresAt: Date.now() + result.ExpiresIn * 1000,
  };
}

// ── JWT claims ─────────────────────────────────────────────────────

const BASE64_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/**
 * Decode a base64url string into its UTF-8 text. Hand-rolled so the
 * module behaves the same on every RN engine without depending on a
 * global `atob`.
 */
function decodeBase64Url(input: string): string {
  const base64 = input.replace(/-/g, '+').replace(/_/g, '/');
  let bits = 0;
  let bitCount = 0;
  const bytes: number[] = [];

  for (const char of base64) {
    if (char === '=') break;
    const value = BASE64_ALPHABET.indexOf(char);
    if (value === -1) continue;
    bits = (bits << 6) | value;
    bitCount += 6;
    if (bitCount >= 8) {
      bitCount -= 8;
      bytes.push((bits >> bitCount) & 0xff);
    }
  }

  // Claims may hold non-ASCII (e.g. a name), so read the bytes as UTF-8.
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    const byte = bytes[i];
    if (byte < 0x80) {
      out += String.fromCharCode(byte);
    } else if (byte < 0xe0) {
      out += String.fromCharCode(((byte & 0x1f) << 6) | (bytes[++i] & 0x3f));
    } else if (byte < 0xf0) {
      out += String.fromCharCode(
        ((byte & 0x0f) << 12) | ((bytes[++i] & 0x3f) << 6) | (bytes[++i] & 0x3f),
      );
    } else {
      out += String.fromCodePoint(
        ((byte & 0x07) << 18) |
          ((bytes[++i] & 0x3f) << 12) |
          ((bytes[++i] & 0x3f) << 6) |
          (bytes[++i] & 0x3f),
      );
    }
  }
  return out;
}

/**
 * Read the claims out of a JWT **without verifying the signature**.
 *
 * Only ever used for display (the user's own email/name) — the API is
 * the sole authority on identity, and it verifies the token properly.
 */
function readJwtClaims(token: string): Record<string, unknown> | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    return JSON.parse(decodeBase64Url(parts[1])) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function identityFromTokens(tokens: StoredTokens): AuthIdentity | null {
  const claims = tokens.idToken ? readJwtClaims(tokens.idToken) : null;
  if (!claims) return null;

  const id = typeof claims.sub === 'string' ? claims.sub : null;
  const email = typeof claims.email === 'string' ? claims.email : null;
  if (!id || !email) return null;

  return {
    id,
    email,
    name: typeof claims.name === 'string' && claims.name ? claims.name : undefined,
  };
}

// ── Registration ───────────────────────────────────────────────────

/**
 * Create an account. Cognito emails a confirmation code unless the pool
 * auto-confirms; pass it to `confirmSignUp` before signing in.
 *
 * The email doubles as the username, lower-cased so "A@x.com" and
 * "a@x.com" can't become two accounts.
 */
export async function signUp(
  email: string,
  password: string,
  name?: string,
): Promise<SignUpResult> {
  const username = normaliseUsername(email);
  const attributes: Array<{ Name: string; Value: string }> = [
    { Name: 'email', Value: username },
  ];
  if (name?.trim()) {
    attributes.push({ Name: 'name', Value: name.trim() });
  }

  const result = await cognitoRequest<{
    UserConfirmed?: boolean;
    CodeDeliveryDetails?: CodeDeliveryDetails;
  }>('SignUp', {
    Username: username,
    Password: password,
    UserAttributes: attributes,
  });

  return {
    userConfirmed: result.UserConfirmed ?? false,
    codeDeliveredTo: result.CodeDeliveryDetails?.Destination,
  };
}

/** Confirm a new account with the code Cognito emailed. */
export async function confirmSignUp(email: string, code: string): Promise<void> {
  await cognitoRequest('ConfirmSignUp', {
    Username: normaliseUsername(email),
    ConfirmationCode: code.trim(),
  });
}

/** Email a fresh confirmation code. Resolves to the masked destination. */
export async function resendConfirmationCode(
  email: string,
): Promise<string | undefined> {
  const result = await cognitoRequest<{ CodeDeliveryDetails?: CodeDeliveryDetails }>(
    'ResendConfirmationCode',
    { Username: normaliseUsername(email) },
  );
  return result.CodeDeliveryDetails?.Destination;
}

// ── Password reset ─────────────────────────────────────────────────

/** Start a password reset; Cognito emails a code. */
export async function forgotPassword(email: string): Promise<string | undefined> {
  const result = await cognitoRequest<{ CodeDeliveryDetails?: CodeDeliveryDetails }>(
    'ForgotPassword',
    { Username: normaliseUsername(email) },
  );
  return result.CodeDeliveryDetails?.Destination;
}

/** Finish a password reset with the emailed code and a new password. */
export async function confirmForgotPassword(
  email: string,
  code: string,
  newPassword: string,
): Promise<void> {
  await cognitoRequest('ConfirmForgotPassword', {
    Username: normaliseUsername(email),
    ConfirmationCode: code.trim(),
    Password: newPassword,
  });
}

// ── Session ────────────────────────────────────────────────────────

/**
 * Sign in with email + password and persist the tokens.
 *
 * @throws ApiError with `code: 'UserNotConfirmedException'` when the
 *   account exists but the emailed code was never entered — the caller
 *   should send the user to the confirmation step.
 */
export async function signIn(
  email: string,
  password: string,
): Promise<AuthIdentity | null> {
  const result = await initiateAuth('USER_PASSWORD_AUTH', {
    USERNAME: normaliseUsername(email),
    PASSWORD: password,
  });
  const tokens = toStoredTokens(result, null);
  await saveTokens(tokens);
  return identityFromTokens(tokens);
}

/**
 * Clear the stored session. The refresh token is revoked server-side
 * first (best-effort — local sign-out must succeed even when offline).
 */
export async function signOut(): Promise<void> {
  const tokens = await loadTokens();
  if (tokens?.refreshToken && isCognitoConfigured()) {
    try {
      await cognitoRequest('RevokeToken', { Token: tokens.refreshToken });
    } catch {
      // Offline, or already revoked — either way the local session goes.
    }
  }
  await saveTokens(null);
}

/** True when a (possibly expired but refreshable) session exists. */
export async function isSignedIn(): Promise<boolean> {
  if (customTokenProvider) return (await customTokenProvider()) != null;
  if (apiConfig.devBearerToken) return true;
  return (await loadTokens()) != null;
}

/** The signed-in user, or `null` when signed out. */
export async function getIdentity(): Promise<AuthIdentity | null> {
  const tokens = await loadTokens();
  return tokens ? identityFromTokens(tokens) : null;
}

async function refreshTokens(tokens: StoredTokens): Promise<StoredTokens | null> {
  if (!tokens.refreshToken) return null;
  try {
    const result = await initiateAuth('REFRESH_TOKEN_AUTH', {
      REFRESH_TOKEN: tokens.refreshToken,
    });
    const next = toStoredTokens(result, tokens);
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

/**
 * Refresh the access token now, regardless of how much life it has left,
 * and return the new one (or `null` when the session can't be renewed).
 *
 * The HTTP client calls this after an unexpected 401: the token looked
 * valid locally but the server rejected it, which happens when the clock
 * is off or the token was revoked mid-session. An external token
 * provider owns its own refreshing, so this defers to it.
 */
export async function refreshAccessToken(): Promise<string | null> {
  if (customTokenProvider) return customTokenProvider();
  if (apiConfig.devBearerToken) return null;

  const tokens = await loadTokens();
  if (!tokens) return null;

  if (!refreshInFlight) {
    refreshInFlight = refreshTokens(tokens).finally(() => {
      refreshInFlight = null;
    });
  }
  const refreshed = await refreshInFlight;
  return refreshed?.accessToken ?? null;
}
