import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';

let mockNetworkListener: ((state: { isConnected?: boolean }) => void) | null = null;
const mockNetworkRemove = jest.fn();
const mockGetNetworkStateAsync = jest.fn(async () => ({ isConnected: true }));

jest.mock('expo-network', () => ({
  __esModule: true,
  getNetworkStateAsync: (...args: unknown[]) =>
    (mockGetNetworkStateAsync as (...a: unknown[]) => unknown)(...args),
  addNetworkStateListener: jest.fn((listener: (state: { isConnected?: boolean }) => void) => {
    mockNetworkListener = listener;
    return { remove: mockNetworkRemove };
  }),
}));

const mockSync = jest.fn(async () => ({ status: 'synced' as const }));
jest.mock('../syncEngine', () => ({
  __esModule: true,
  sync: (...args: unknown[]) => (mockSync as (...a: unknown[]) => unknown)(...args),
}));

import { startSyncTriggers, stopSyncTriggers } from '../triggers';
import { emitLocalWrite } from '../localWriteBus';
import * as Journal from '../../storage/syncJournal';
import { syncConfig } from '../config';

const mockAppStateListeners: Array<(state: string) => void> = [];
const mockAppStateRemove = jest.fn();

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  jest.useFakeTimers();
  mockAppStateListeners.length = 0;
  mockNetworkListener = null;
  mockGetNetworkStateAsync.mockResolvedValue({ isConnected: true });
  syncConfig.debounceMs = 3000;
  syncConfig.minIntervalMs = 24 * 60 * 60 * 1000;

  jest.spyOn(AppState, 'addEventListener').mockImplementation(((
    _event: string,
    listener: (state: string) => void,
  ) => {
    mockAppStateListeners.push(listener);
    return { remove: mockAppStateRemove };
  }) as typeof AppState.addEventListener);

  // React Native's own jest mock sets `currentState` to a bare `jest.fn()`,
  // not a status string — triggers.ts calls `.match()` on it, so tests need
  // a real string here.
  (AppState as { currentState: string }).currentState = 'active';
});

afterEach(() => {
  stopSyncTriggers();
  jest.useRealTimers();
});

describe('save-triggered debounce', () => {
  it('coalesces a burst of local writes into a single sync call', async () => {
    startSyncTriggers();
    await jest.advanceTimersByTimeAsync(0); // let the startup syncIfDue() chain settle
    mockSync.mockClear();

    emitLocalWrite('plant');
    jest.advanceTimersByTime(1000);
    emitLocalWrite('plant');
    jest.advanceTimersByTime(1000);
    emitLocalWrite('area');

    // Not yet — each write pushed the debounce window out again.
    jest.advanceTimersByTime(2999);
    expect(mockSync).not.toHaveBeenCalled();

    await jest.advanceTimersByTimeAsync(1);
    expect(mockSync).toHaveBeenCalledTimes(1);
  });
});

describe('foreground trigger', () => {
  it('syncs on foregrounding when the periodic interval has elapsed', async () => {
    await Journal.setMeta({
      lastSuccessAt: new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString(),
    });
    startSyncTriggers();
    await jest.advanceTimersByTimeAsync(0);
    mockSync.mockClear();

    expect(mockAppStateListeners).toHaveLength(1);
    mockAppStateListeners[0]('background');
    mockAppStateListeners[0]('active');
    await jest.advanceTimersByTimeAsync(0);

    expect(mockSync).toHaveBeenCalledTimes(1);
  });

  it('does not sync on foregrounding when the last sync was recent', async () => {
    await Journal.setMeta({ lastSuccessAt: new Date().toISOString() });
    startSyncTriggers();
    await jest.advanceTimersByTimeAsync(0);
    mockSync.mockClear();

    mockAppStateListeners[0]('background');
    mockAppStateListeners[0]('active');
    await jest.advanceTimersByTimeAsync(0);

    expect(mockSync).not.toHaveBeenCalled();
  });
});

describe('network-restored trigger', () => {
  it('syncs when connectivity returns and something is dirty', async () => {
    await Journal.markDirty('plant', 'p1');
    mockGetNetworkStateAsync.mockResolvedValue({ isConnected: false });
    startSyncTriggers();
    await jest.advanceTimersByTimeAsync(0);
    mockSync.mockClear();

    expect(mockNetworkListener).not.toBeNull();
    mockNetworkListener!({ isConnected: true });
    await jest.advanceTimersByTimeAsync(0);

    expect(mockSync).toHaveBeenCalledTimes(1);
  });

  it('does not sync when connectivity returns and nothing is dirty', async () => {
    mockGetNetworkStateAsync.mockResolvedValue({ isConnected: false });
    startSyncTriggers();
    await jest.advanceTimersByTimeAsync(0);
    mockSync.mockClear();

    mockNetworkListener!({ isConnected: true });
    await jest.advanceTimersByTimeAsync(0);

    expect(mockSync).not.toHaveBeenCalled();
  });

  it('does not sync on an offline-to-offline no-op transition', async () => {
    mockGetNetworkStateAsync.mockResolvedValue({ isConnected: false });
    startSyncTriggers();
    await jest.advanceTimersByTimeAsync(0);
    mockSync.mockClear();

    mockNetworkListener!({ isConnected: false });
    await jest.advanceTimersByTimeAsync(0);

    expect(mockSync).not.toHaveBeenCalled();
  });
});

describe('teardown', () => {
  it('removes every listener and clears timers on stop', async () => {
    startSyncTriggers();
    await jest.advanceTimersByTimeAsync(0);

    stopSyncTriggers();

    expect(mockAppStateRemove).toHaveBeenCalled();
    expect(mockNetworkRemove).toHaveBeenCalled();

    mockSync.mockClear();
    emitLocalWrite('plant');
    jest.advanceTimersByTime(10_000);
    expect(mockSync).not.toHaveBeenCalled();
  });

  it('is idempotent — a second start before stop does not double-register', async () => {
    startSyncTriggers();
    await jest.advanceTimersByTimeAsync(0);
    startSyncTriggers();
    await jest.advanceTimersByTimeAsync(0);

    expect(mockAppStateListeners).toHaveLength(1);
  });
});
