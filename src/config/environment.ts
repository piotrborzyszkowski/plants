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
} as const;

export type Environment = typeof environment;
