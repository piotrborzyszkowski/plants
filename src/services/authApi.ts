/**
 * Auth API — the **simulated**, local-only account backend.
 *
 * ─── WHICH AUTH RUNS? ─────────────────────────────────────────────
 * Real accounts live in AWS Cognito and are implemented in
 * `src/api/auth.ts` — that is the pool the plants v2 API verifies
 * tokens against, so it is the only path that makes API-backed
 * features work. AuthContext picks it whenever the build sets
 * EXPO_PUBLIC_COGNITO_CLIENT_ID.
 *
 * This module is the fallback for local-only Alpha1 builds with no
 * Cognito configured: it fakes a successful backend (including a
 * clearly-fake token) so the sign-in/sign-up UI stays usable with no
 * network. Nothing here talks to a real server.
 *
 * The HTTP branches below target `environment.api.auth`, which is
 * still a placeholder host — they only run if `backendSync` is turned
 * on, which no build does today. Prefer extending the Cognito path
 * over reviving these.
 * ──────────────────────────────────────────────────────────────────
 */

import { environment } from '../config';
import { apiFetch } from './apiClient';

// ── Types ──────────────────────────────────────────────────────────

export interface AuthUser {
  id: string;
  email: string;
  /** Optional display name chosen at sign-up. */
  name?: string;
}

/** A signed-in session: the API token plus the user it belongs to. */
export interface AuthSession {
  token: string;
  user: AuthUser;
}

export interface RegisterInput {
  email: string;
  password: string;
  name?: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

// ── Simulated backend (Alpha1) ─────────────────────────────────────

const USE_BACKEND: boolean = environment.features.backendSync;

const SIMULATED_DELAY_MS = 600;

function simulatedSession(email: string, name?: string): AuthSession {
  const normalisedEmail = email.trim().toLowerCase();
  return {
    // Clearly fake token — replaced by the backend-issued one later.
    token: `dev-token-${Date.now().toString(36)}`,
    user: {
      id: `local-${normalisedEmail}`,
      email: normalisedEmail,
      name: name?.trim() || undefined,
    },
  };
}

// ── Public API ─────────────────────────────────────────────────────

/** Create a new account and sign in. Resolves to the new session. */
export async function register(input: RegisterInput): Promise<AuthSession> {
  if (!USE_BACKEND) {
    await new Promise((resolve) => setTimeout(resolve, SIMULATED_DELAY_MS));
    return simulatedSession(input.email, input.name);
  }

  return apiFetch<AuthSession>(environment.api.auth.register, {
    method: 'POST',
    body: {
      email: input.email.trim().toLowerCase(),
      password: input.password,
      name: input.name?.trim() || undefined,
    },
  });
}

/** Sign in to an existing account. Resolves to the session. */
export async function login(input: LoginInput): Promise<AuthSession> {
  if (!USE_BACKEND) {
    await new Promise((resolve) => setTimeout(resolve, SIMULATED_DELAY_MS));
    return simulatedSession(input.email);
  }

  return apiFetch<AuthSession>(environment.api.auth.login, {
    method: 'POST',
    body: {
      email: input.email.trim().toLowerCase(),
      password: input.password,
    },
  });
}

/**
 * Invalidate the current token server-side. Best-effort: local
 * sign-out proceeds even if this call fails (e.g. while offline).
 */
export async function logout(): Promise<void> {
  if (!USE_BACKEND) {
    return;
  }

  try {
    await apiFetch<void>(environment.api.auth.logout, { method: 'POST' });
  } catch (error) {
    console.warn('[authApi] Logout request failed (ignored):', error);
  }
}
