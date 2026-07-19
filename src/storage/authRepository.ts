/**
 * Persistence for the auth session (token + user).
 *
 * Stored in AsyncStorage alongside the rest of the app data so the
 * user stays signed in across app restarts.
 */
import { getItem, setItemOrThrow, removeItem } from './asyncStorageClient';
import type { AuthSession } from '../services/authApi';

const AUTH_SESSION_KEY = 'auth/session';

/** Load the persisted session, or `null` when signed out. */
export async function getStoredSession(): Promise<AuthSession | null> {
  const session = await getItem<AuthSession>(AUTH_SESSION_KEY);
  // Guard against corrupt / legacy payloads.
  if (!session || typeof session.token !== 'string' || !session.user) {
    return null;
  }
  return session;
}

/**
 * Persist the session after sign-in / sign-up. Rethrows if the write
 * fails so the caller can avoid entering a "signed in but not persisted"
 * state.
 */
export async function saveSession(session: AuthSession): Promise<void> {
  await setItemOrThrow(AUTH_SESSION_KEY, session);
}

/** Remove the persisted session on sign-out. */
export async function clearSession(): Promise<void> {
  await removeItem(AUTH_SESSION_KEY);
}
