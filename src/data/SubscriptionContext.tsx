/**
 * SubscriptionContext — Plantera Premium entitlement state.
 *
 * Sits inside <AuthProvider> and follows the auth session:
 *  - signed in  → restores the cached subscription (and refreshes it
 *    from the backend once one exists),
 *  - signed out → clears all subscription state,
 *  - a 403 entitlement rejection from the API drops the local cache so
 *    premium gates re-prompt.
 *
 * Premium (an active subscription) unlocks the API-backed features;
 * everything local stays free — see <AuthGate> and SubscriptionScreen.
 */
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import * as SubscriptionApi from '../services/subscriptionApi';
import { isEntitled } from '../services/subscriptionApi';
import { setOnEntitlementRequired } from '../services/apiClient';
import * as SubscriptionRepo from '../storage/subscriptionRepository';
import { useAuth } from './AuthContext';
import type { Subscription, SubscriptionPlan } from '../services/subscriptionApi';

// ──────────────────────── Context shape ──────────────────────────

export interface SubscriptionContextValue {
  /** Current subscription, or `null` when none. */
  subscription: Subscription | null;
  /** True while entitled to premium (active, or canceled but not yet lapsed). */
  isSubscribed: boolean;
  /** `restoring` until the subscription state is known. */
  status: 'restoring' | 'ready';

  /** Subscribe to (or switch to) the given plan. Throws on failure. */
  subscribe: (plan: SubscriptionPlan) => Promise<void>;
  /** Cancel; access continues until the end of the paid period. Throws on failure. */
  cancelSubscription: () => Promise<void>;
}

const SubscriptionContext = createContext<SubscriptionContextValue | null>(null);

// ──────────────────────── Provider ───────────────────────────────

export const SubscriptionProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { status: authStatus } = useAuth();
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [status, setStatus] = useState<'restoring' | 'ready'>('restoring');

  // ── Follow the auth session ──

  useEffect(() => {
    if (authStatus === 'restoring') {
      setStatus('restoring');
      return;
    }

    if (authStatus === 'signedOut') {
      setSubscription(null);
      setStatus('ready');
      SubscriptionRepo.clearSubscription();
      return;
    }

    // Signed in → cached value first so gates settle without a spinner,
    // then refresh from the billing service, which is authoritative.
    let cancelled = false;

    (async () => {
      const cached = await SubscriptionRepo.getStoredSubscription();
      if (cancelled) return;
      setSubscription(cached);
      setStatus('ready');

      try {
        const fresh = await SubscriptionApi.getSubscription();
        if (cancelled) return;
        // `null` is an answer, not a miss: the account has no
        // subscription, so a stale cached one must go.
        setSubscription(fresh);
        if (fresh) {
          await SubscriptionRepo.saveSubscription(fresh);
        } else {
          await SubscriptionRepo.clearSubscription();
        }
      } catch (error) {
        // Keep the cached value; refresh is best-effort.
        console.warn('[Subscription] Refresh failed:', error);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authStatus]);

  // ── Server says entitlement lapsed → drop the local cache ──

  const dropLocalSubscription = useCallback(() => {
    setSubscription(null);
    SubscriptionRepo.clearSubscription();
  }, []);

  useEffect(() => {
    setOnEntitlementRequired(dropLocalSubscription);
    return () => setOnEntitlementRequired(null);
  }, [dropLocalSubscription]);

  // ── Actions ──

  const subscribe = useCallback(async (plan: SubscriptionPlan) => {
    const next = await SubscriptionApi.subscribe(plan);
    await SubscriptionRepo.saveSubscription(next);
    setSubscription(next);
  }, []);

  const cancelSubscription = useCallback(async () => {
    if (!subscription) return;
    const next = await SubscriptionApi.cancelSubscription();
    await SubscriptionRepo.saveSubscription(next);
    setSubscription(next);
  }, [subscription]);

  // ── Memoised value ──

  const value = useMemo<SubscriptionContextValue>(
    () => ({
      subscription,
      isSubscribed: isEntitled(subscription),
      status,
      subscribe,
      cancelSubscription,
    }),
    [subscription, status, subscribe, cancelSubscription],
  );

  return (
    <SubscriptionContext.Provider value={value}>
      {children}
    </SubscriptionContext.Provider>
  );
};

// ──────────────────────── Hook ───────────────────────────────────

export function useSubscription(): SubscriptionContextValue {
  const ctx = useContext(SubscriptionContext);
  if (!ctx) {
    throw new Error('useSubscription must be used within a <SubscriptionProvider>');
  }
  return ctx;
}
