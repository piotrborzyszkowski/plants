/**
 * Sync feature flags, read from Expo public env vars (see `.env.example`).
 *
 * Kept separate from `src/api/config.ts` (transport config shared with every
 * API call) and `src/config/environment.ts` (the legacy Alpha1 placeholder
 * backend flags) — sync is neither of those, and mixing it into either
 * would make it harder to find.
 */

const env: Record<string, string | undefined> =
  typeof process !== 'undefined' && process.env ? process.env : {};

function envFlag(name: string, fallback: boolean): boolean {
  const value = env[name];
  if (value === undefined) return fallback;
  return value === 'true' || value === '1';
}

function envNumber(name: string, fallback: number): number {
  const value = env[name];
  if (value === undefined) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export const syncConfig = {
  /** Master switch. Off by default until Phase 3 has soaked in dev builds. */
  enabled: envFlag('EXPO_PUBLIC_SYNC_ENABLED', false),
  /** Foreground periodic-check floor. Default 24h. */
  minIntervalMs: envNumber('EXPO_PUBLIC_SYNC_MIN_INTERVAL_MS', 24 * 60 * 60 * 1000),
  /** Save-triggered sync debounce. Default 3s (handoff's 2–5s window). */
  debounceMs: envNumber('EXPO_PUBLIC_SYNC_DEBOUNCE_MS', 3000),
};
