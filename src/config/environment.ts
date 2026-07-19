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
   * Backend API configuration.
   *
   * ─── PLACEHOLDERS ───────────────────────────────────────────────
   * The backend endpoints are TBD. `baseUrl` and the paths below are
   * placeholders — swap them for the real values once the backend
   * contract is finalised. No other code changes should be needed:
   * everything goes through `services/apiClient.ts`.
   * ─────────────────────────────────────────────────────────────────
   */
  api: {
    /** TODO(backend): replace with the real API base URL. */
    baseUrl: 'https://api.plantera.example',

    /** TODO(backend): replace with the real auth endpoint paths. */
    auth: {
      register: '/v1/auth/register',
      login: '/v1/auth/login',
      logout: '/v1/auth/logout',
      me: '/v1/auth/me',
    },

    /** TODO(backend): replace with the real billing endpoint paths. */
    billing: {
      subscription: '/v1/billing/subscription',
      subscribe: '/v1/billing/subscribe',
      cancel: '/v1/billing/cancel',
    },
  },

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
