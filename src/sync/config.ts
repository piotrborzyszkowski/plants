/**
 * Sync feature flags, read from Expo public env vars (see `.env.example`).
 *
 * Kept separate from `src/api/config.ts` (transport config shared with every
 * API call) and `src/config/environment.ts` (billing) — sync is neither of
 * those, and mixing it into either would make it harder to find.
 */

/**
 * Written out in full so babel-preset-expo can substitute the values at
 * build time — reading `process.env` through a variable or a computed
 * key is left alone by the transform and yields `undefined` in a release
 * bundle, whatever the build environment held. See `src/api/config.ts`.
 */
const env = {
  EXPO_PUBLIC_SYNC_ENABLED: process.env.EXPO_PUBLIC_SYNC_ENABLED,
  EXPO_PUBLIC_SYNC_MIN_INTERVAL_MS: process.env.EXPO_PUBLIC_SYNC_MIN_INTERVAL_MS,
  EXPO_PUBLIC_SYNC_DEBOUNCE_MS: process.env.EXPO_PUBLIC_SYNC_DEBOUNCE_MS,
};

function envFlag(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  return value === 'true' || value === '1';
}

function envNumber(value: string | undefined, fallback: number): number {
  if (value === undefined) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export const syncConfig = {
  /** Master switch. Off by default until Phase 3 has soaked in dev builds. */
  enabled: envFlag(env.EXPO_PUBLIC_SYNC_ENABLED, false),
  /** Foreground periodic-check floor. Default 24h. */
  minIntervalMs: envNumber(env.EXPO_PUBLIC_SYNC_MIN_INTERVAL_MS, 24 * 60 * 60 * 1000),
  /** Save-triggered sync debounce. Default 3s (handoff's 2–5s window). */
  debounceMs: envNumber(env.EXPO_PUBLIC_SYNC_DEBOUNCE_MS, 3000),
};
