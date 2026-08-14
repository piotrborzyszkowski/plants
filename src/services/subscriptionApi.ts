/**
 * Subscription API — Plantera Premium billing.
 *
 * Every call goes to the billing service at `environment.api.baseUrl`
 * (EXPO_PUBLIC_BILLING_API_BASE_URL). There is no simulated mode: with
 * no base URL configured these calls fail with a "not configured"
 * ApiError rather than inventing a subscription the server has never
 * heard of.
 *
 * The assumed contract:
 *
 *   GET  {subscription} (Bearer token) → Subscription | null
 *   POST {subscribe}    { plan }       → Subscription
 *   POST {cancel}       (Bearer token) → Subscription (canceled)
 *
 * Server-side, entitlement is owned by the Plants API: RevenueCat
 * webhooks write it, and premium routes answer
 * `403 { error: 'Active subscription required' }`
 * (see plants/src/middleware/entitlementCheck.ts) — the API client
 * turns that into the global entitlement-required handler. That 403 is
 * the authority; anything cached on-device is only a hint.
 */

import { environment } from '../config';
import { apiFetch } from './apiClient';

// ── Types ──────────────────────────────────────────────────────────

/** The only two plans — no other options are planned. */
export type SubscriptionPlan = 'monthly' | 'yearly';

export interface Subscription {
  plan: SubscriptionPlan;
  /**
   * `active`   — entitled to premium features.
   * `canceled` — cancellation requested; stays entitled until
   *              `currentPeriodEnd`, then lapses.
   */
  status: 'active' | 'canceled';
  /** ISO date the current billing period ends (renewal or expiry). */
  currentPeriodEnd: string;
}

/** True when the subscription still grants premium access. */
export function isEntitled(subscription: Subscription | null): boolean {
  if (!subscription) return false;
  return new Date(subscription.currentPeriodEnd).getTime() > Date.now();
}

// ── Plan metadata (display) ────────────────────────────────────────
//
// TODO(billing): prices will eventually come from a plans endpoint /
// the store; until then this is the single source of truth for the UI.

export interface PlanInfo {
  plan: SubscriptionPlan;
  /** Price in USD for one billing period. */
  price: number;
  /** Billing period label, e.g. "month". */
  period: 'month' | 'year';
  /** Effective monthly price, for comparison. */
  monthlyEquivalent: number;
  /** Savings vs. paying monthly, when any. */
  savingsLabel?: string;
}

export const PLAN_INFO: Record<SubscriptionPlan, PlanInfo> = {
  monthly: {
    plan: 'monthly',
    price: 10,
    period: 'month',
    monthlyEquivalent: 10,
  },
  yearly: {
    plan: 'yearly',
    price: 90,
    period: 'year',
    monthlyEquivalent: 7.5,
    savingsLabel: 'Save 25%',
  },
};

// ── Public API ─────────────────────────────────────────────────────

/** Fetch the current user's subscription, or `null` when none. */
export async function getSubscription(): Promise<Subscription | null> {
  return apiFetch<Subscription | null>(environment.api.billing.subscription);
}

/** Start a subscription on the given plan (or switch plans). */
export async function subscribe(plan: SubscriptionPlan): Promise<Subscription> {
  return apiFetch<Subscription>(environment.api.billing.subscribe, {
    method: 'POST',
    body: { plan },
  });
}

/**
 * Cancel the subscription. Access continues until the end of the paid
 * period (the returned subscription carries status `canceled`).
 */
export async function cancelSubscription(): Promise<Subscription> {
  return apiFetch<Subscription>(environment.api.billing.cancel, {
    method: 'POST',
  });
}
