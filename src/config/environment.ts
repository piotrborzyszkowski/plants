/**
 * Alpha1 Environment Configuration
 *
 * This is the local-only Alpha1 build.
 * No backend, no AI, no network calls for plant analysis or storage.
 * All data lives on-device.
 */

export const environment = {
  /** Current app phase */
  phase: 'alpha1' as const,

  /** Human-readable label */
  label: 'Plantera — Local Only',

  /** App version */
  version: '0.1.0',

  /** Backend / AI flags — all disabled for Alpha1 */
  features: {
    backendSync: false,
    aiAnalysis: false,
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
