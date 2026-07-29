/**
 * Persistence for the Cognito session.
 *
 * Tokens are credentials, so they belong in the platform secure store
 * (iOS Keychain / Android Keystore), not in AsyncStorage where any
 * process with filesystem access can read them.
 *
 * Two details drive the shape of this module:
 *
 * 1. **One key per token.** Expo's SecureStore documents a 2048-byte
 *    ceiling per value and throws above it on Android. A single JSON
 *    blob holding three JWTs would sit right at that edge — refresh
 *    tokens alone run to ~1.5 KB — so each token gets its own entry.
 * 2. **SecureStore isn't everywhere.** It has no web implementation, and
 *    the app has a web target. When it is unavailable we fall back to
 *    AsyncStorage so the session still persists; that is a real (if
 *    unavoidable) downgrade, so it is logged once.
 *
 * Sessions written by earlier builds live under a single AsyncStorage
 * key; `readTokens` migrates and erases those on first read.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

/** Pre-secure-store location: one JSON blob under one AsyncStorage key. */
const LEGACY_KEY = '@plantera/auth_tokens';

/**
 * SecureStore keys must be alphanumeric plus `.`, `-` and `_` — the
 * `@plantera/` prefix used elsewhere in the app is not valid here.
 */
const KEYS = {
  accessToken: 'plantera.auth.accessToken',
  idToken: 'plantera.auth.idToken',
  refreshToken: 'plantera.auth.refreshToken',
  expiresAt: 'plantera.auth.expiresAt',
} as const;

export interface StoredTokens {
  accessToken: string;
  /** Carries the user's profile claims (email, name); not sent to the API. */
  idToken: string | null;
  refreshToken: string | null;
  /** Epoch ms after which `accessToken` is no longer valid. */
  expiresAt: number;
}

// ── Backend selection ──────────────────────────────────────────────

let securePreferred: boolean | null = null;

async function useSecureStore(): Promise<boolean> {
  if (securePreferred === null) {
    try {
      securePreferred = await SecureStore.isAvailableAsync();
    } catch {
      securePreferred = false;
    }
    if (!securePreferred) {
      console.warn(
        '[auth] Secure storage is unavailable on this platform; ' +
          'falling back to AsyncStorage for session tokens.',
      );
    }
  }
  return securePreferred;
}

/** Reset the cached availability probe. Test seam. */
export function resetTokenStoreForTests(): void {
  securePreferred = null;
}

async function readValue(key: string): Promise<string | null> {
  if (await useSecureStore()) {
    return SecureStore.getItemAsync(key);
  }
  return AsyncStorage.getItem(key);
}

async function writeValue(key: string, value: string): Promise<void> {
  if (await useSecureStore()) {
    await SecureStore.setItemAsync(key, value);
    return;
  }
  await AsyncStorage.setItem(key, value);
}

async function deleteValue(key: string): Promise<void> {
  if (await useSecureStore()) {
    await SecureStore.deleteItemAsync(key);
    return;
  }
  await AsyncStorage.removeItem(key);
}

// ── Legacy migration ───────────────────────────────────────────────

function parseLegacy(raw: string): StoredTokens | null {
  try {
    const parsed = JSON.parse(raw) as Partial<StoredTokens>;
    if (typeof parsed.accessToken !== 'string' || typeof parsed.expiresAt !== 'number') {
      return null;
    }
    return {
      accessToken: parsed.accessToken,
      idToken: typeof parsed.idToken === 'string' ? parsed.idToken : null,
      refreshToken: typeof parsed.refreshToken === 'string' ? parsed.refreshToken : null,
      expiresAt: parsed.expiresAt,
    };
  } catch {
    return null;
  }
}

/**
 * Move a pre-secure-store session across, then delete the old copy so a
 * plaintext token is never left behind.
 */
async function migrateLegacyTokens(): Promise<StoredTokens | null> {
  let raw: string | null;
  try {
    raw = await AsyncStorage.getItem(LEGACY_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;

  const tokens = parseLegacy(raw);
  if (tokens) {
    await writeTokens(tokens);
  }
  // Drop the legacy entry either way: unparseable means unusable.
  await AsyncStorage.removeItem(LEGACY_KEY).catch(() => undefined);
  return tokens;
}

// ── Public API ─────────────────────────────────────────────────────

/** Load the persisted session, migrating a legacy one if that's all there is. */
export async function readTokens(): Promise<StoredTokens | null> {
  let accessToken: string | null;
  let expiresAtRaw: string | null;
  try {
    [accessToken, expiresAtRaw] = await Promise.all([
      readValue(KEYS.accessToken),
      readValue(KEYS.expiresAt),
    ]);
  } catch {
    return null;
  }

  if (!accessToken || !expiresAtRaw) {
    return migrateLegacyTokens();
  }

  const expiresAt = Number(expiresAtRaw);
  if (!Number.isFinite(expiresAt)) return null;

  const [idToken, refreshToken] = await Promise.all([
    readValue(KEYS.idToken).catch(() => null),
    readValue(KEYS.refreshToken).catch(() => null),
  ]);

  return { accessToken, idToken, refreshToken, expiresAt };
}

/** Persist the session. Rethrows so callers can avoid a half-saved state. */
export async function writeTokens(tokens: StoredTokens): Promise<void> {
  await writeValue(KEYS.accessToken, tokens.accessToken);
  await writeValue(KEYS.expiresAt, String(tokens.expiresAt));

  if (tokens.idToken) {
    await writeValue(KEYS.idToken, tokens.idToken);
  } else {
    await deleteValue(KEYS.idToken).catch(() => undefined);
  }

  if (tokens.refreshToken) {
    await writeValue(KEYS.refreshToken, tokens.refreshToken);
  } else {
    await deleteValue(KEYS.refreshToken).catch(() => undefined);
  }
}

/** Remove every stored token, including any legacy copy. */
export async function clearTokens(): Promise<void> {
  await Promise.all([
    deleteValue(KEYS.accessToken).catch(() => undefined),
    deleteValue(KEYS.idToken).catch(() => undefined),
    deleteValue(KEYS.refreshToken).catch(() => undefined),
    deleteValue(KEYS.expiresAt).catch(() => undefined),
    AsyncStorage.removeItem(LEGACY_KEY).catch(() => undefined),
  ]);
}
