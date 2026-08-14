/**
 * Environment Configuration
 *
 * The app always talks to the real backend as configured — there is no
 * simulated or on-device dummy mode to fall back to. The Plants v2 API
 * (identification, suggestions, profiles, care plans, CRUD) is
 * configured in `src/api/config.ts`; accounts live in the Cognito user
 * pool that API verifies tokens against.
 *
 * This module holds the *other* backend — billing — which is not part of
 * the v2 contract and therefore has its own base URL. See `.env.example`.
 */

/**
 * Written out in full so babel-preset-expo can substitute the value at
 * build time — an aliased or computed `process.env` read is left alone
 * and comes back `undefined` in a release bundle. See `src/api/config.ts`.
 */
const env = {
  EXPO_PUBLIC_BILLING_API_BASE_URL: process.env.EXPO_PUBLIC_BILLING_API_BASE_URL,
};

function stripTrailingSlash(url: string): string {
  return url.endsWith('/') ? url.slice(0, -1) : url;
}

export const environment = {
  /** Current app phase */
  phase: 'alpha1' as const,

  /** Human-readable label */
  label: 'Plantera',

  /** App version */
  version: '0.1.0',

  /** Data storage mode: records live on-device and sync via `/v2/sync`. */
  storageMode: 'local' as const,

  /**
   * Billing API configuration.
   *
   * `baseUrl` comes from EXPO_PUBLIC_BILLING_API_BASE_URL and is empty
   * until a build sets it — `services/apiClient` then fails the call with
   * a clear "not configured" error rather than posting to a placeholder
   * host. Server-side, entitlement itself is owned by the Plants API
   * (RevenueCat webhooks → `requireEntitlement`), which answers 403 on
   * premium routes; the API client turns that into the global
   * entitlement-required handler.
   */
  api: {
    baseUrl: stripTrailingSlash(env.EXPO_PUBLIC_BILLING_API_BASE_URL ?? ''),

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
