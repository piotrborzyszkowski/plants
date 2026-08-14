/**
 * On-device stand-in for the billing service.
 *
 * Used only when `environment.api.mockBilling` is on — by default that
 * means a dev build with no EXPO_PUBLIC_BILLING_API_BASE_URL set, so the
 * subscribe / cancel flows can be exercised before the real service
 * exists. A production build with no base URL still fails loudly; see
 * `config/environment`.
 *
 * It behaves like the server, not like a cache: state lives under its own
 * storage key and is the authority while mocking is on.
 * `storage/subscriptionRepository` stays what it always was — the local
 * cache of whatever the "backend" last said.
 */

import { getItem, setItem, removeItem } from '../storage/asyncStorageClient';
import { ApiError } from './apiClient';
import type { Subscription, SubscriptionPlan } from './subscriptionApi';

/** Deliberately not the key `subscriptionRepository` caches under. */
const MOCK_KEY = 'mock/billing/subscription';

/**
 * Enough delay for the UI's pending states ("Subscribing…", "Canceling…")
 * to actually render, so mocked flows look like the real ones.
 */
const DEFAULT_LATENCY_MS = 400;

let latencyMs = DEFAULT_LATENCY_MS;

function delay(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

let warned = false;

/** Say it once per session, so mocked billing is never a silent surprise. */
function warnOnce(): void {
  if (warned) return;
  warned = true;
  console.warn(
    '[Billing] Using the mock billing backend — subscriptions are ' +
      'simulated on-device and no payment is taken. Set ' +
      'EXPO_PUBLIC_BILLING_API_BASE_URL to talk to the real service.',
  );
}

/**
 * End of the billing period starting at `from`.
 *
 * JS rolls day overflow into the next month (Jan 31 + 1 month → Mar 3),
 * so an overshoot is clamped back to the last day of the intended month.
 */
function periodEnd(from: Date, plan: SubscriptionPlan): string {
  const end = new Date(from);
  const day = end.getDate();
  if (plan === 'yearly') {
    end.setFullYear(end.getFullYear() + 1);
  } else {
    end.setMonth(end.getMonth() + 1);
  }
  if (end.getDate() !== day) end.setDate(0);
  return end.toISOString();
}

async function read(): Promise<Subscription | null> {
  return getItem<Subscription>(MOCK_KEY);
}

async function write(subscription: Subscription): Promise<Subscription> {
  await setItem(MOCK_KEY, subscription);
  return subscription;
}

// ── The three billing calls ────────────────────────────────────────

/** Mirrors `GET {subscription}` — `null` when the account has none. */
export async function getSubscription(): Promise<Subscription | null> {
  warnOnce();
  await delay(latencyMs);
  return read();
}

/**
 * Mirrors `POST {subscribe}`. Also handles switching plans: the new plan
 * simply replaces the old one and the period restarts from now.
 */
export async function subscribe(plan: SubscriptionPlan): Promise<Subscription> {
  warnOnce();
  await delay(latencyMs);
  const now = new Date();
  return write({
    plan,
    status: 'active',
    currentPeriodEnd: periodEnd(now, plan),
  });
}

/**
 * Mirrors `POST {cancel}` — access is kept until the end of the period
 * already paid for, so `currentPeriodEnd` is left untouched.
 */
export async function cancelSubscription(): Promise<Subscription> {
  warnOnce();
  await delay(latencyMs);
  const current = await read();
  if (!current) {
    throw new ApiError('There is no subscription to cancel.', 404);
  }
  return write({ ...current, status: 'canceled' });
}

// ── Test / dev helpers ─────────────────────────────────────────────

/** Forget the simulated subscription, as if the account never had one. */
export async function resetMockBilling(): Promise<void> {
  await removeItem(MOCK_KEY);
}

/**
 * Override the simulated network latency; pass nothing to restore the
 * default. Tests set it to 0 so a suite isn't mostly sleep.
 */
export function setMockLatency(ms: number = DEFAULT_LATENCY_MS): void {
  latencyMs = ms;
}
