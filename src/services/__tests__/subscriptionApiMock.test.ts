/**
 * The mock billing backend, and the switch that routes calls to it.
 *
 * The point of these is that mocking is *scoped*: it stands in for the
 * billing service in dev, and must never quietly do so in a release
 * build that simply forgot to set a base URL.
 */

import { environment } from '../../config';
import * as mock from '../subscriptionApiMock';
import * as subscriptionApi from '../subscriptionApi';
import { isEntitled } from '../subscriptionApi';

// The real calls would go out over fetch; nothing here should reach it.
const fetchMock = jest.fn();
global.fetch = fetchMock as unknown as typeof fetch;

/** `environment` is a frozen-by-convention const object, not a real one. */
function setMockBilling(enabled: boolean): void {
  (environment.api as { mockBilling: boolean }).mockBilling = enabled;
}

const originalMockBilling = environment.api.mockBilling;

beforeEach(async () => {
  fetchMock.mockReset();
  mock.setMockLatency(0);
  await mock.resetMockBilling();
  setMockBilling(true);
});

// Safety net: a test that leaves fake timers on would otherwise deadlock
// every test after it on the mock's own `setTimeout`.
afterEach(() => {
  jest.useRealTimers();
});

afterAll(() => {
  setMockBilling(originalMockBilling);
  mock.setMockLatency();
});

describe('mock billing backend', () => {
  it('starts with no subscription', async () => {
    await expect(mock.getSubscription()).resolves.toBeNull();
  });

  it('subscribes, and the subscription grants entitlement', async () => {
    const subscription = await mock.subscribe('monthly');

    expect(subscription.plan).toBe('monthly');
    expect(subscription.status).toBe('active');
    expect(isEntitled(subscription)).toBe(true);
  });

  it('persists the subscription across calls', async () => {
    await mock.subscribe('yearly');

    const read = await mock.getSubscription();
    expect(read).not.toBeNull();
    expect(read?.plan).toBe('yearly');
  });

  it('ends a monthly period about a month out, a yearly one about a year', async () => {
    const monthly = await mock.subscribe('monthly');
    const monthlyDays =
      (new Date(monthly.currentPeriodEnd).getTime() - Date.now()) / 86_400_000;
    expect(monthlyDays).toBeGreaterThan(27);
    expect(monthlyDays).toBeLessThan(32);

    const yearly = await mock.subscribe('yearly');
    const yearlyDays =
      (new Date(yearly.currentPeriodEnd).getTime() - Date.now()) / 86_400_000;
    expect(yearlyDays).toBeGreaterThan(364);
    expect(yearlyDays).toBeLessThan(367);
  });

  /**
   * Jan 31 + 1 month is Mar 3 by JS's own arithmetic; a billing period
   * that skips February entirely would be a bug worth not shipping.
   */
  it('clamps a period end that would overflow into the next month', async () => {
    // Fake the clock only — faking `setTimeout` too would hang the
    // mock's own simulated latency.
    jest
      .useFakeTimers({ doNotFake: ['setTimeout', 'clearTimeout'] })
      .setSystemTime(new Date('2027-01-31T12:00:00Z'));
    try {
      const subscription = await mock.subscribe('monthly');
      const end = new Date(subscription.currentPeriodEnd);
      expect(end.getMonth()).toBe(1); // February, not March
    } finally {
      jest.useRealTimers();
    }
  });

  it('switches plans, restarting the period', async () => {
    await mock.subscribe('monthly');
    const switched = await mock.subscribe('yearly');

    expect(switched.plan).toBe('yearly');
    expect(switched.status).toBe('active');
  });

  it('cancels but keeps access to the end of the paid period', async () => {
    const active = await mock.subscribe('monthly');
    const canceled = await mock.cancelSubscription();

    expect(canceled.status).toBe('canceled');
    // Already paid for — the end date must not be brought forward.
    expect(canceled.currentPeriodEnd).toBe(active.currentPeriodEnd);
    expect(isEntitled(canceled)).toBe(true);
  });

  it('refuses to cancel when there is no subscription', async () => {
    await expect(mock.cancelSubscription()).rejects.toThrow(/no subscription/i);
  });

  it('forgets everything on reset', async () => {
    await mock.subscribe('monthly');
    await mock.resetMockBilling();

    await expect(mock.getSubscription()).resolves.toBeNull();
  });
});

describe('routing between the mock and the real service', () => {
  it('serves subscription calls from the mock without any network call', async () => {
    await subscriptionApi.subscribe('monthly');
    const subscription = await subscriptionApi.getSubscription();

    expect(subscription?.plan).toBe('monthly');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('cancels through the mock', async () => {
    await subscriptionApi.subscribe('monthly');

    await expect(subscriptionApi.cancelSubscription()).resolves.toMatchObject({
      status: 'canceled',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  /**
   * The whole safety argument for defaulting the mock on in dev: with it
   * off and no base URL, the call must still fail loudly rather than fall
   * back to fabricated data.
   */
  it('still fails with "not configured" when mocking is off and no base URL is set', async () => {
    setMockBilling(false);
    const configured = environment.api.baseUrl;
    (environment.api as { baseUrl: string }).baseUrl = '';

    try {
      await expect(subscriptionApi.getSubscription()).rejects.toThrow(
        /not configured/i,
      );
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      (environment.api as { baseUrl: string }).baseUrl = configured;
    }
  });
});
