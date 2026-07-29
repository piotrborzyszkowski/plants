/**
 * AuthContext — global authentication state.
 *
 * Owns the current user and the session behind every API call:
 *  - restores the persisted session on launch,
 *  - makes the token available to both API clients (see below),
 *  - exposes the full account lifecycle: sign-up → email confirmation →
 *    sign-in, plus password reset and sign-out,
 *  - signs the user out automatically when the backend rejects the
 *    token (401 via the API client's unauthorized handler).
 *
 * ── Two backends, one session ─────────────────────────────────────
 * When the build has Cognito configured (EXPO_PUBLIC_COGNITO_CLIENT_ID,
 * see `.env.example`) this context drives the real thing through
 * `src/api/auth.ts`: accounts live in the Cognito user pool that the
 * plants v2 API verifies tokens against, so signing in here is what
 * makes AI calls work.
 *
 * Without that config the app stays in local-only Alpha1 mode and the
 * simulated backend in `services/authApi.ts` keeps the flow usable
 * end-to-end (no network, no real account).
 *
 * The two API clients get the token by different routes: `src/api`
 * pulls it from `auth.getAccessToken()` itself, while the older
 * `services/apiClient` is handed the same function as a token provider,
 * so both always send a currently-valid (auto-refreshed) token.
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
  useRef,
  useState,
} from 'react';
import * as api from '../api';
import { ApiError } from '../api';
import * as AuthApi from '../services/authApi';
import {
  setAuthToken,
  setAuthTokenProvider,
  setOnUnauthorized,
} from '../services/apiClient';
import * as AuthRepo from '../storage/authRepository';
import type { AuthUser } from '../services/authApi';

/**
 * True when this build talks to a real Cognito user pool.
 *
 * Read at the point of use rather than captured at module load: the
 * answer comes from build-time config and cannot change at runtime, but
 * a module-load constant bakes it in at import time, which makes the
 * choice invisible to anything that loads this module early.
 */
const useCognito = (): boolean => api.isCognitoConfigured();

/**
 * Stand-in user for the dev-bearer-token escape hatch
 * (EXPO_PUBLIC_DEV_BEARER_TOKEN): a session exists and API calls work,
 * but there are no ID-token claims to name it with.
 */
const DEV_TOKEN_USER: AuthUser = {
  id: 'dev-bearer-token',
  email: 'Developer session',
};

// ──────────────────────── Context shape ──────────────────────────

/**
 * - `restoring` — reading the persisted session on launch.
 * - `signedOut` — no account connected; local features still work.
 * - `signedIn`  — token available; API-backed features unlocked.
 */
export type AuthStatus = 'restoring' | 'signedOut' | 'signedIn';

/**
 * A sign-up (or a sign-in against an unconfirmed account) that is
 * waiting for the code Cognito emailed.
 */
export interface PendingConfirmation {
  email: string;
  /** Masked address the code went to, e.g. "j***@example.com". */
  destination?: string;
}

/** What happened when a password reset was requested. */
export interface ForgotPasswordOutcome {
  /** Masked address the reset code went to, when one was sent. */
  destination?: string;
  /**
   * True when the account exists but never confirmed its email. No reset
   * code was sent — `pendingConfirmation` is set instead, and the user
   * needs to finish confirming before a reset is possible.
   */
  needsConfirmation: boolean;
}

export interface AuthContextValue {
  /** Current user, or `null` when signed out. */
  user: AuthUser | null;
  status: AuthStatus;
  /** Convenience: `status === 'signedIn'`. */
  isAuthenticated: boolean;

  /**
   * Set while an account is waiting for its emailed confirmation code.
   * Screens show the code step for as long as this is non-null.
   */
  pendingConfirmation: PendingConfirmation | null;

  /**
   * Sign in to an existing account. Throws on failure — except for an
   * unconfirmed account, which is not an error but a missing step: it
   * resolves with `pendingConfirmation` set instead.
   */
  signIn: (email: string, password: string) => Promise<void>;
  /**
   * Create an account. Resolves signed-in when the pool auto-confirms,
   * otherwise with `pendingConfirmation` set. Throws on failure.
   */
  signUp: (email: string, password: string, name?: string) => Promise<void>;
  /**
   * Confirm the pending account with the emailed code, then sign in
   * automatically when the password from this session is still known.
   */
  confirmSignUp: (code: string) => Promise<void>;
  /** Email a fresh confirmation code for the pending account. */
  resendConfirmationCode: () => Promise<void>;
  /**
   * Jump to the confirmation step for `email` and send a code.
   *
   * The automatic routes into this step depend on recognising a Cognito
   * error, and one of them can only be recognised by its message text.
   * This is the user-driven way in, so an unconfirmed account is never a
   * dead end even if that recognition fails.
   */
  startConfirmation: (email: string) => void;
  /** Abandon the confirmation step (e.g. the user backs out). */
  cancelConfirmation: () => void;

  /**
   * Start a password reset; Cognito emails a code. An account that never
   * confirmed its email cannot reset a password, so that case resolves
   * with `needsConfirmation` and switches to the confirmation step.
   */
  forgotPassword: (email: string) => Promise<ForgotPasswordOutcome>;
  /** Finish a password reset and sign in with the new password. */
  confirmForgotPassword: (
    email: string,
    code: string,
    newPassword: string,
  ) => Promise<void>;

  /** Sign out and clear the persisted session. */
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

// ──────────────────────── Provider ───────────────────────────────

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [status, setStatus] = useState<AuthStatus>('restoring');
  const [pendingConfirmation, setPendingConfirmation] =
    useState<PendingConfirmation | null>(null);

  /**
   * Password from the in-flight sign-up, kept in memory only (never
   * persisted) so confirming the emailed code can sign the user in
   * without asking them to type it again.
   */
  const pendingPassword = useRef<string | null>(null);

  // ── Restore persisted session on launch ──

  useEffect(() => {
    let cancelled = false;

    const restore = async (): Promise<void> => {
      if (useCognito()) {
        // The token provider must be in place before anything can call
        // the API, sign-in or not — `getAccessToken` simply answers
        // `null` while signed out.
        setAuthTokenProvider(api.getAccessToken);
        const signedIn = await api.isSignedIn();
        if (cancelled) return;
        if (!signedIn) {
          setStatus('signedOut');
          return;
        }
        setUser((await api.getIdentity()) ?? DEV_TOKEN_USER);
        setStatus('signedIn');
        return;
      }

      const session = await AuthRepo.getStoredSession();
      if (cancelled) return;
      if (session) {
        setAuthToken(session.token);
        setUser(session.user);
        setStatus('signedIn');
      } else {
        setStatus('signedOut');
      }
    };

    restore().catch(() => {
      if (!cancelled) setStatus('signedOut');
    });

    return () => {
      cancelled = true;
    };
  }, []);

  // ── Shared session teardown ──

  const clearLocalSession = useCallback(async () => {
    pendingPassword.current = null;
    setUser(null);
    setStatus('signedOut');
    setPendingConfirmation(null);
    if (!useCognito()) {
      setAuthToken(null);
      await AuthRepo.clearSession();
    }
  }, []);

  // Expired / revoked token → drop the session so gated UI re-prompts.
  useEffect(() => {
    setOnUnauthorized(clearLocalSession);
    return () => setOnUnauthorized(null);
  }, [clearLocalSession]);

  // ── Session entry points ──

  /** Adopt the Cognito session that `src/api/auth` just persisted. */
  const applyCognitoSession = useCallback((identity: api.AuthIdentity | null) => {
    pendingPassword.current = null;
    setUser(identity ?? DEV_TOKEN_USER);
    setStatus('signedIn');
    setPendingConfirmation(null);
  }, []);

  const applySimulatedSession = useCallback(async (session: AuthApi.AuthSession) => {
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

  // ── Actions ──

  /**
   * Switch to the confirmation step for `email` and send a fresh code.
   *
   * Reached from two places — signing in to an unconfirmed account, and
   * asking to reset its password — because in both the account exists
   * and the only thing standing in the way is the unentered code.
   */
  const resumeConfirmation = useCallback((email: string) => {
    const resumed = { email: email.trim() };
    setPendingConfirmation(resumed);

    // Deliberately not awaited. The code is a courtesy side effect of
    // resuming, but the confirmation step is already on screen: keeping
    // this promise pending would keep the caller's "submitting" flag
    // set, which disables the very field the user is being asked to type
    // into — for the whole round trip, or the full timeout when the pool
    // is unreachable.
    void api
      .resendConfirmationCode(email)
      .then((destination) => {
        if (!destination) return;
        // Only annotate the confirmation this call belongs to — the user
        // may have cancelled or moved on by now.
        setPendingConfirmation((current) =>
          current && current.email === resumed.email
            ? { ...current, destination }
            : current,
        );
      })
      .catch(() => undefined);
  }, []);

  const signIn = useCallback(
    async (email: string, password: string) => {
      if (!useCognito()) {
        await applySimulatedSession(await AuthApi.login({ email, password }));
        return;
      }

      try {
        applyCognitoSession(await api.signIn(email, password));
      } catch (error) {
        // Registered but never confirmed: not a failure, just an
        // unfinished sign-up. Resume it instead of reporting an error.
        if (error instanceof ApiError && error.code === 'UserNotConfirmedException') {
          // Keep the password so confirming can sign them straight in.
          pendingPassword.current = password;
          resumeConfirmation(email);
          return;
        }
        throw error;
      }
    },
    [applyCognitoSession, applySimulatedSession, resumeConfirmation],
  );

  const signUp = useCallback(
    async (email: string, password: string, name?: string) => {
      if (!useCognito()) {
        await applySimulatedSession(await AuthApi.register({ email, password, name }));
        return;
      }

      const result = await api.signUp(email, password, name);
      if (result.userConfirmed) {
        // Pool auto-confirms — no code to enter.
        applyCognitoSession(await api.signIn(email, password));
        return;
      }
      pendingPassword.current = password;
      setPendingConfirmation({
        email: email.trim(),
        destination: result.codeDeliveredTo,
      });
    },
    [applyCognitoSession, applySimulatedSession],
  );

  const confirmSignUp = useCallback(
    async (code: string) => {
      const pending = pendingConfirmation;
      if (!pending) {
        throw new Error('There is no account waiting to be confirmed.');
      }

      await api.confirmSignUp(pending.email, code);

      const password = pendingPassword.current;
      if (!password) {
        // Confirmed on a later launch, so the password is gone — the
        // account is usable, the user just signs in normally.
        setPendingConfirmation(null);
        return;
      }
      applyCognitoSession(await api.signIn(pending.email, password));
    },
    [pendingConfirmation, applyCognitoSession],
  );

  const resendConfirmationCode = useCallback(async () => {
    const pending = pendingConfirmation;
    if (!pending) return;
    const destination = await api.resendConfirmationCode(pending.email);
    if (destination) {
      setPendingConfirmation({ ...pending, destination });
    }
  }, [pendingConfirmation]);

  const cancelConfirmation = useCallback(() => {
    pendingPassword.current = null;
    setPendingConfirmation(null);
  }, []);

  const startConfirmation = useCallback(
    (email: string) => {
      // No password is captured: the user chose this, so there is no
      // sign-in attempt to carry credentials over from.
      pendingPassword.current = null;
      resumeConfirmation(email);
    },
    [resumeConfirmation],
  );

  const forgotPassword = useCallback(
    async (email: string): Promise<ForgotPasswordOutcome> => {
      try {
        return { destination: await api.forgotPassword(email), needsConfirmation: false };
      } catch (error) {
        // Cognito refuses to reset a password for an account that never
        // verified its email. Asking the user to confirm is the actual
        // next step, so route them there instead of reporting a failure
        // whose wording ("no registered/verified email or phone_number")
        // tells them nothing they can act on.
        if (error instanceof ApiError && error.code === 'UserNotConfirmedException') {
          resumeConfirmation(email);
          return { needsConfirmation: true };
        }
        throw error;
      }
    },
    [resumeConfirmation],
  );

  const confirmForgotPassword = useCallback(
    async (email: string, code: string, newPassword: string) => {
      await api.confirmForgotPassword(email, code, newPassword);
      applyCognitoSession(await api.signIn(email, newPassword));
    },
    [applyCognitoSession],
  );

  const signOut = useCallback(async () => {
    // Best-effort server-side invalidation; local state clears regardless.
    if (useCognito()) {
      await api.signOut().catch(() => undefined);
    } else {
      await AuthApi.logout();
    }
    await clearLocalSession();
  }, [clearLocalSession]);

  // ── Memoised value ──

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      status,
      isAuthenticated: status === 'signedIn',
      pendingConfirmation,
      signIn,
      signUp,
      confirmSignUp,
      resendConfirmationCode,
      cancelConfirmation,
      startConfirmation,
      forgotPassword,
      confirmForgotPassword,
      signOut,
    }),
    [
      user,
      status,
      pendingConfirmation,
      signIn,
      signUp,
      confirmSignUp,
      resendConfirmationCode,
      cancelConfirmation,
      startConfirmation,
      forgotPassword,
      confirmForgotPassword,
      signOut,
    ],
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
