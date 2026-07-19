/**
 * AuthContext — global authentication state.
 *
 * Owns the current user + API token:
 *  - restores the persisted session from AsyncStorage on launch,
 *  - pushes the token into the API client so every request carries it,
 *  - exposes signIn / signUp / signOut actions,
 *  - signs the user out automatically when the backend rejects the
 *    token (401 via the API client's unauthorized handler).
 *
 * Accounts are optional for general (local) use of the app; screens
 * that perform API-backed operations gate themselves with <AuthGate>.
 */
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import * as AuthApi from '../services/authApi';
import { setAuthToken, setOnUnauthorized } from '../services/apiClient';
import * as AuthRepo from '../storage/authRepository';
import type { AuthUser } from '../services/authApi';

// ──────────────────────── Context shape ──────────────────────────

/**
 * - `restoring` — reading the persisted session on launch.
 * - `signedOut` — no account connected; local features still work.
 * - `signedIn`  — token available; API-backed features unlocked.
 */
export type AuthStatus = 'restoring' | 'signedOut' | 'signedIn';

export interface AuthContextValue {
  /** Current user, or `null` when signed out. */
  user: AuthUser | null;
  status: AuthStatus;
  /** Convenience: `status === 'signedIn'`. */
  isAuthenticated: boolean;

  /** Sign in to an existing account. Throws on failure. */
  signIn: (email: string, password: string) => Promise<void>;
  /** Create an account and sign in. Throws on failure. */
  signUp: (email: string, password: string, name?: string) => Promise<void>;
  /** Sign out and clear the persisted session. */
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

// ──────────────────────── Provider ───────────────────────────────

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [status, setStatus] = useState<AuthStatus>('restoring');

  // ── Restore persisted session on launch ──

  useEffect(() => {
    let cancelled = false;

    AuthRepo.getStoredSession().then((session) => {
      if (cancelled) return;
      if (session) {
        setAuthToken(session.token);
        setUser(session.user);
        setStatus('signedIn');
      } else {
        setStatus('signedOut');
      }
    });

    return () => {
      cancelled = true;
    };
  }, []);

  // ── Shared session teardown ──

  const clearLocalSession = useCallback(async () => {
    setAuthToken(null);
    setUser(null);
    setStatus('signedOut');
    await AuthRepo.clearSession();
  }, []);

  // Expired / revoked token → drop the session so gated UI re-prompts.
  useEffect(() => {
    setOnUnauthorized(clearLocalSession);
    return () => setOnUnauthorized(null);
  }, [clearLocalSession]);

  // ── Actions ──

  const applySession = useCallback(async (session: AuthApi.AuthSession) => {
    // Persist first: only flip to signed-in once the session is on disk, so
    // we never report "signed in" with nothing to restore on next launch.
    try {
      await AuthRepo.saveSession(session);
    } catch (error) {
      throw new Error(
        "Couldn't save your session on this device. Please try again.",
      );
    }
    setAuthToken(session.token);
    setUser(session.user);
    setStatus('signedIn');
  }, []);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const session = await AuthApi.login({ email, password });
      await applySession(session);
    },
    [applySession],
  );

  const signUp = useCallback(
    async (email: string, password: string, name?: string) => {
      const session = await AuthApi.register({ email, password, name });
      await applySession(session);
    },
    [applySession],
  );

  const signOut = useCallback(async () => {
    // Best-effort server-side invalidation; local state clears regardless.
    await AuthApi.logout();
    await clearLocalSession();
  }, [clearLocalSession]);

  // ── Memoised value ──

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      status,
      isAuthenticated: status === 'signedIn',
      signIn,
      signUp,
      signOut,
    }),
    [user, status, signIn, signUp, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

// ──────────────────────── Hook ───────────────────────────────────

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an <AuthProvider>');
  }
  return ctx;
}
