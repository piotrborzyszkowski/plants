/**
 * AuthContext — manages Cognito authentication state.
 *
 * On mount, restores a persisted session from AsyncStorage.
 * Exposes signIn, signUp, confirmSignUp, and signOut actions.
 * The idToken is available for attaching to API requests.
 */
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as CognitoService from '../services/cognitoService';

// ── Storage keys ──────────────────────────────────────────────────

const STORAGE_KEYS = {
  idToken: '@plantera/auth_id_token',
  accessToken: '@plantera/auth_access_token',
  refreshToken: '@plantera/auth_refresh_token',
  userId: '@plantera/auth_user_id',
};

// ── Context shape ─────────────────────────────────────────────────

export interface AuthContextValue {
  /** True once the initial token-restore attempt is complete. */
  ready: boolean;
  /** The logged-in user's Cognito sub (userId), or null if not authenticated. */
  userId: string | null;
  /** Cognito IdToken for API Authorization headers. */
  idToken: string | null;
  /** Whether email verification is pending after sign-up. */
  pendingConfirmation: boolean;
  /** Email awaiting confirmation (needed to call confirmSignUp). */
  pendingEmail: string | null;

  signIn(email: string, password: string): Promise<void>;
  signUp(email: string, password: string, name: string): Promise<void>;
  confirmSignUp(code: string): Promise<void>;
  signOut(): Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

// ── Provider ──────────────────────────────────────────────────────

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [ready, setReady] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [idToken, setIdToken] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState<string | null>(null);
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);

  // ── Restore persisted session on mount ──

  useEffect(() => {
    (async () => {
      try {
        const [storedId, storedRefresh, storedUserId] = await Promise.all([
          AsyncStorage.getItem(STORAGE_KEYS.idToken),
          AsyncStorage.getItem(STORAGE_KEYS.refreshToken),
          AsyncStorage.getItem(STORAGE_KEYS.userId),
        ]);

        if (storedRefresh && storedId) {
          // Try to refresh — idToken may be expired (1hr TTL)
          try {
            const refreshed = await CognitoService.refreshSession(storedRefresh);
            await persistTokens(refreshed.idToken, refreshed.accessToken, refreshed.refreshToken);
            const sub = CognitoService.getSubFromIdToken(refreshed.idToken) ?? storedUserId;
            setIdToken(refreshed.idToken);
            setRefreshToken(refreshed.refreshToken);
            setUserId(sub);
          } catch {
            // Refresh token also expired — stay logged out, clear storage
            await clearStorage();
          }
        }
      } catch (err) {
        console.warn('[Auth] Failed to restore session:', err);
      } finally {
        setReady(true);
      }
    })();
  }, []);

  // ── Helpers ──

  async function persistTokens(id: string, access: string, refresh: string) {
    await AsyncStorage.multiSet([
      [STORAGE_KEYS.idToken, id],
      [STORAGE_KEYS.accessToken, access],
      [STORAGE_KEYS.refreshToken, refresh],
    ]);
  }

  async function clearStorage() {
    await AsyncStorage.multiRemove(Object.values(STORAGE_KEYS));
  }

  // ── Actions ──

  const signIn = useCallback(async (email: string, password: string) => {
    const tokens = await CognitoService.signIn(email, password);
    await persistTokens(tokens.idToken, tokens.accessToken, tokens.refreshToken);
    const sub = CognitoService.getSubFromIdToken(tokens.idToken);
    if (sub) await AsyncStorage.setItem(STORAGE_KEYS.userId, sub);
    setIdToken(tokens.idToken);
    setRefreshToken(tokens.refreshToken);
    setUserId(sub);
  }, []);

  const signUp = useCallback(async (email: string, password: string, name: string) => {
    await CognitoService.signUp(email, password, name);
    setPendingEmail(email);
  }, []);

  const confirmSignUp = useCallback(
    async (code: string) => {
      if (!pendingEmail) throw new Error('No pending email to confirm.');
      await CognitoService.confirmSignUp(pendingEmail, code);
      setPendingEmail(null);
    },
    [pendingEmail],
  );

  const signOut = useCallback(async () => {
    await clearStorage();
    setIdToken(null);
    setRefreshToken(null);
    setUserId(null);
    setPendingEmail(null);
  }, []);

  // ── Value ──

  const value = useMemo<AuthContextValue>(
    () => ({
      ready,
      userId,
      idToken,
      pendingConfirmation: pendingEmail !== null,
      pendingEmail,
      signIn,
      signUp,
      confirmSignUp,
      signOut,
    }),
    [ready, userId, idToken, pendingEmail, signIn, signUp, confirmSignUp, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

// ── Hook ──────────────────────────────────────────────────────────

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within <AuthProvider>');
  return ctx;
}
