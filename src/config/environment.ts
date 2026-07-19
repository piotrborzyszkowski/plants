/**
 * Environment Configuration
 *
 * The default build is the local-only Alpha1 configuration: no backend,
 * no network calls for plant analysis or storage — all data lives
 * on-device.
 *
 * Individual backend features can be switched on per build via Expo
 * public environment variables (see `.env.example`). Setting
 * `EXPO_PUBLIC_AI_ANALYSIS=true` routes plant identification /
 * suggestions through the real Plants AI API (configured in
 * `src/api/config.ts`) instead of the on-device dummy data.
 */

const env: Record<string, string | undefined> =
  typeof process !== 'undefined' && process.env ? process.env : {};

function envFlag(name: string, fallback: boolean): boolean {
  const value = env[name];
  if (value === undefined) return fallback;
  return value === 'true' || value === '1';
}

export const environment = {
  /** Current app phase */
  phase: 'alpha1' as const,

  /** Human-readable label */
  label: 'Plantera — Local Only',

  /** App version */
  version: '0.1.0',

  /** Backend / AI flags — all disabled by default for Alpha1 */
  features: {
    backendSync: false,
    /** When true, AI suggestions come from the Plants API (`src/api`). */
    aiAnalysis: envFlag('EXPO_PUBLIC_AI_ANALYSIS', false),
    cloudStorage: false,
    remoteNotifications: false,
  },

  /** Data storage mode */
  storageMode: 'local' as const,

  /**
   * Delay (ms) before showing the "thinking" / loading indicator after a
   * backend call starts. Keeps the UI quiet on fast responses; shows
   * feedback quickly on slow ones. Override per environment via this value.
   *
   * Recommended range: 400–600 ms.
   */
  thinkingDelayMs: 500,

  /**
   * Upper bound for the explicit plant count when a plant record is set to
   * "Multiple plants" mode. Change this constant to raise or lower the limit
   * without touching any UI code.
   */
  maxPlantQuantity: 10,
} as const;

export type Environment = typeof environment;
