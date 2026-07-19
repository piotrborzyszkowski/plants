/**
 * Persistence for the user's subscription state.
 *
 * Cached in AsyncStorage so entitlement is known immediately on
 * launch; the backend remains the source of truth once it exists
 * (SubscriptionContext refreshes from the API and re-persists).
 * Cleared on sign-out alongside the auth session.
 */
import { getItem, setItem, removeItem } from './asyncStorageClient';
import type { Subscription } from '../services/subscriptionApi';

const SUBSCRIPTION_KEY = 'auth/subscription';

/** Load the cached subscription, or `null` when none. */
export async function getStoredSubscription(): Promise<Subscription | null> {
  const subscription = await getItem<Subscription>(SUBSCRIPTION_KEY);
  // Guard against corrupt / legacy payloads.
  if (
    !subscription ||
    typeof subscription.plan !== 'string' ||
    typeof subscription.currentPeriodEnd !== 'string'
  ) {
    return null;
  }
  return subscription;
}

/** Cache the subscription after subscribe / refresh. */
export async function saveSubscription(subscription: Subscription): Promise<void> {
  await setItem(SUBSCRIPTION_KEY, subscription);
}

/** Remove the cached subscription (sign-out, entitlement lapse). */
export async function clearSubscription(): Promise<void> {
  await removeItem(SUBSCRIPTION_KEY);
}
