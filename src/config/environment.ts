/**
 * Environment Configuration
 *
 * The app always talks to the real backend as configured. The Plants v2
 * API (identification, suggestions, profiles, care plans, CRUD) is
 * configured in `src/api/config.ts`; accounts live in the Cognito user
 * pool that API verifies tokens against. Neither has a simulated mode.
 *
 * This module holds the *other* backend — billing — which is not part of
 * the v2 contract and therefore has its own base URL. Billing is the one
 * exception to the no-dummy-mode rule: it can be served by an on-device
 * fake in dev (`mockBilling` below), because the real service is not
 * something a developer can stand up locally. See `.env.example`.
 */

/**
 * Written out in full so babel-preset-expo can substitute the value at
 * build time — an aliased or computed `process.env` read is left alone
 * and comes back `undefined` in a release bundle. See `src/api/config.ts`.
 *
 * Every variable this module consults must appear here: a name that is
 * only mentioned further down reads as `undefined` everywhere, in dev as
 * well as in a build, and the setting silently keeps its default.
 */
const env = {
  EXPO_PUBLIC_BILLING_API_BASE_URL: process.env.EXPO_PUBLIC_BILLING_API_BASE_URL,
  EXPO_PUBLIC_BILLING_MOCK: process.env.EXPO_PUBLIC_BILLING_MOCK,
};

function stripTrailingSlash(url: string): string {
  return url.endsWith('/') ? url.slice(0, -1) : url;
}

const billingBaseUrl = stripTrailingSlash(
  env.EXPO_PUBLIC_BILLING_API_BASE_URL ?? '',
);

/** Guarded like `process` above — this module is imported outside RN too. */
const isDev = typeof __DEV__ !== 'undefined' && __DEV__;

/**
 * Takes the *value* rather than the variable's name — a name would have
 * to be looked up with a computed index, which is both the read
 * babel-preset-expo cannot inline and a way to ask for a variable that
 * `env` above never declared.
 */
function envFlag(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === '') return fallback;
  return value === 'true' || value === '1';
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
   * host, unless `mockBilling` diverted the call first.
   * Server-side, entitlement itself is owned by the Plants API
   * (RevenueCat webhooks → `requireEntitlement`), which answers 403 on
   * premium routes; the API client turns that into the global
   * entitlement-required handler.
   */
  api: {
    baseUrl: billingBaseUrl,

    /**
     * Serve billing from the on-device fake (`services/subscriptionApiMock`)
     * instead of `baseUrl`.
     *
     * Defaults to on in dev builds that have no billing base URL — the
     * subscribe/cancel flows are then walkable before the real service
     * exists. It stays *off* in every compiled build whatever the base
     * URL, so a release that forgot the variable still fails loudly
     * rather than handing out free simulated subscriptions.
     *
     * EXPO_PUBLIC_BILLING_MOCK overrides that either way, and a build
     * meant for testing has to say so: `__DEV__` is false in an EAS
     * build of any profile, so the internal `preview` profile sets the
     * variable in eas.json. Production deliberately does not.
     */
    mockBilling: envFlag(
      env.EXPO_PUBLIC_BILLING_MOCK,
      isDev && !billingBaseUrl,
    ),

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
