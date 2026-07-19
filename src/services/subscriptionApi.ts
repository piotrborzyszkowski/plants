/**
 * Subscription API — Plantera Premium billing.
 *
 * ─── SWAP GUIDE ───────────────────────────────────────────────────
 * The backend endpoints are TBD. All paths live in
 * `environment.api.billing` as placeholders, and the request/response
 * shapes below are the assumed contract:
 *
 *   GET  {subscription} (Bearer token) → Subscription | null
 *   POST {subscribe}    { plan }       → Subscription
 *   POST {cancel}       (Bearer token) → Subscription (canceled)
 *
 * Server-side, entitlement is enforced by the API answering
 * `403 { error: 'Active subscription required' }` on premium routes
 * (see plants/src/middleware/entitlementCheck.ts) — the API client
 * turns that into the global entitlement-required handler.
 *
 * While `environment.features.backendSync` is false (Alpha1, local
 * only) the functions simulate a successful backend so the whole
 * subscribe flow is usable end-to-end. Payment collection itself is
 * out of scope until the billing provider is chosen.
 * ──────────────────────────────────────────────────────────────────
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
// TODO(backend): prices will eventually come from a plans endpoint /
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

// ── Simulated backend (Alpha1) ─────────────────────────────────────

const USE_BACKEND: boolean = environment.features.backendSync;

const SIMULATED_DELAY_MS = 600;

function simulatedSubscription(plan: SubscriptionPlan): Subscription {
  const end = new Date();
  if (plan === 'yearly') {
    end.setFullYear(end.getFullYear() + 1);
  } else {
    end.setMonth(end.getMonth() + 1);
  }
  return {
    plan,
    status: 'active',
    currentPeriodEnd: end.toISOString(),
  };
}

// ── Public API ─────────────────────────────────────────────────────

/** Fetch the current user's subscription, or `null` when none. */
export async function getSubscription(): Promise<Subscription | null> {
  if (!USE_BACKEND) {
    // Simulated mode has no server-side state; the SubscriptionContext
    // restores the locally persisted subscription instead.
    return null;
  }

  return apiFetch<Subscription | null>(environment.api.billing.subscription);
}

/** Start a subscription on the given plan (or switch plans). */
export async function subscribe(plan: SubscriptionPlan): Promise<Subscription> {
  if (!USE_BACKEND) {
    await new Promise((resolve) => setTimeout(resolve, SIMULATED_DELAY_MS));
    return simulatedSubscription(plan);
  }

  return apiFetch<Subscription>(environment.api.billing.subscribe, {
    method: 'POST',
    body: { plan },
  });
}

/**
 * Cancel the subscription. Access continues until the end of the paid
 * period (the returned subscription carries status `canceled`).
 */
export async function cancelSubscription(
  current: Subscription,
): Promise<Subscription> {
  if (!USE_BACKEND) {
    await new Promise((resolve) => setTimeout(resolve, SIMULATED_DELAY_MS));
    return { ...current, status: 'canceled' };
  }

  return apiFetch<Subscription>(environment.api.billing.cancel, {
    method: 'POST',
  });
}
