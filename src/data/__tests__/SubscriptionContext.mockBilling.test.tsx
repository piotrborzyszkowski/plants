/**
 * SubscriptionContext against the mock billing backend.
 *
 * The unit tests in `services/__tests__/subscriptionApiMock` cover the
 * fake itself; this one covers what the user actually sees — that with
 * no billing service configured, a dev build can subscribe, stays
 * entitled across a relaunch, and cancels without the API client ever
 * being asked for a base URL it hasn't got.
 */

import React from 'react';
import { renderHook, waitFor, act } from '@testing-library/react-native';

jest.mock('../AuthContext', () => ({
  useAuth: jest.fn(),
}));

import { useAuth } from '../AuthContext';
import { environment } from '../../config';
import * as mock from '../../services/subscriptionApiMock';
import * as SubscriptionRepo from '../../storage/subscriptionRepository';
import {
  SubscriptionProvider,
  useSubscription,
  type SubscriptionContextValue,
} from '../SubscriptionContext';

const fetchMock = jest.fn();
global.fetch = fetchMock as unknown as typeof fetch;

const originalMockBilling = environment.api.mockBilling;

function signedIn(): void {
  (useAuth as jest.Mock).mockReturnValue({ status: 'signedIn' });
}

async function renderSubscription() {
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <SubscriptionProvider>{children}</SubscriptionProvider>
  );
  const view = renderHook(() => useSubscription(), { wrapper });
  await waitFor(() => expect(view.result.current.status).toBe('ready'));
  return view.result as { current: SubscriptionContextValue };
}

beforeEach(async () => {
  fetchMock.mockReset();
  mock.setMockLatency(0);
  await mock.resetMockBilling();
  await SubscriptionRepo.clearSubscription();
  (environment.api as { mockBilling: boolean }).mockBilling = true;
  signedIn();
});

afterAll(() => {
  (environment.api as { mockBilling: boolean }).mockBilling = originalMockBilling;
  mock.setMockLatency();
});

describe('SubscriptionContext with mock billing', () => {
  it('settles as not subscribed, with no network call attempted', async () => {
    const result = await renderSubscription();

    expect(result.current.subscription).toBeNull();
    expect(result.current.isSubscribed).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('subscribes and becomes entitled', async () => {
    const result = await renderSubscription();

    await act(async () => {
      await result.current.subscribe('monthly');
    });

    expect(result.current.subscription?.plan).toBe('monthly');
    expect(result.current.isSubscribed).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  /** The mock is the "server": a fresh provider must find the same answer. */
  it('keeps the subscription across a remount', async () => {
    const first = await renderSubscription();
    await act(async () => {
      await first.current.subscribe('yearly');
    });

    const second = await renderSubscription();
    await waitFor(() => expect(second.current.isSubscribed).toBe(true));
    expect(second.current.subscription?.plan).toBe('yearly');
  });

  it('cancels, keeping access until the period ends', async () => {
    const result = await renderSubscription();
    await act(async () => {
      await result.current.subscribe('monthly');
    });

    await act(async () => {
      await result.current.cancelSubscription();
    });

    expect(result.current.subscription?.status).toBe('canceled');
    // Cancelling is not an instant lock-out — the paid period still runs.
    expect(result.current.isSubscribed).toBe(true);
  });

  it('clears everything on sign-out', async () => {
    const result = await renderSubscription();
    await act(async () => {
      await result.current.subscribe('monthly');
    });

    (useAuth as jest.Mock).mockReturnValue({ status: 'signedOut' });
    const signedOutView = await renderSubscription();

    expect(signedOutView.current.subscription).toBeNull();
    expect(signedOutView.current.isSubscribed).toBe(false);
  });
});
