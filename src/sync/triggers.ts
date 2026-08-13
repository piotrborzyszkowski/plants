/**
 * The three triggers a normal sync cycle runs on, plus foregrounding —
 * docs/SYNC_PLAN.md §5. All of them ultimately call the same single-flight
 * `sync()`, so overlapping triggers coalesce for free.
 *
 *  - **Periodic**: on foreground, if more than `syncConfig.minIntervalMs`
 *    has passed since the last successful sync, plus an in-app interval
 *    timer at the same period for sessions that stay foregrounded.
 *  - **On save**: `localWriteBus` fires after every repository mutation;
 *    debounced so a burst of edits from one screen becomes one sync.
 *  - **Network restored**: only when there is something dirty to push —
 *    regaining Wi-Fi with nothing pending should not hit the API.
 */
import { AppState, type AppStateStatus } from 'react-native';
import * as Network from 'expo-network';
import { sync } from './syncEngine';
import { onLocalWrite } from './localWriteBus';
import * as Journal from '../storage/syncJournal';
import { syncConfig } from './config';

let started = false;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let periodicInterval: ReturnType<typeof setInterval> | null = null;
let appStateSub: { remove: () => void } | null = null;
let networkSub: { remove: () => void } | null = null;
let unsubscribeLocalWrite: (() => void) | null = null;
let wasOffline = false;

function scheduleDebouncedSync(): void {
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    void sync();
  }, syncConfig.debounceMs);
}

async function syncIfDue(): Promise<void> {
  const meta = await Journal.getMeta();
  const due =
    !meta.lastSuccessAt ||
    Date.now() - new Date(meta.lastSuccessAt).getTime() > syncConfig.minIntervalMs;
  if (due) await sync();
}

async function syncIfDirty(): Promise<void> {
  const dirty = await Journal.listDirty();
  if (dirty.length > 0) await sync();
}

function handleAppStateChange(previous: { current: AppStateStatus }) {
  return (next: AppStateStatus) => {
    if (previous.current.match(/inactive|background/) && next === 'active') {
      void syncIfDue();
    }
    previous.current = next;
  };
}

/**
 * Wire up every trigger. Call once, near app start (see `SyncContext`).
 * Idempotent — a second call is a no-op — and returns a teardown function.
 */
export function startSyncTriggers(): () => void {
  if (started) return stopSyncTriggers;
  started = true;

  const appState = { current: AppState.currentState };
  appStateSub = AppState.addEventListener('change', handleAppStateChange(appState));

  periodicInterval = setInterval(() => void syncIfDue(), syncConfig.minIntervalMs);

  unsubscribeLocalWrite = onLocalWrite(() => scheduleDebouncedSync());

  Network.getNetworkStateAsync()
    .then((state) => {
      wasOffline = state.isConnected === false;
    })
    .catch(() => undefined);
  networkSub = Network.addNetworkStateListener((state) => {
    const isOnline = state.isConnected !== false;
    if (wasOffline && isOnline) void syncIfDirty();
    wasOffline = !isOnline;
  });

  void syncIfDue(); // also check once at startup

  return stopSyncTriggers;
}

export function stopSyncTriggers(): void {
  started = false;
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = null;
  if (periodicInterval) clearInterval(periodicInterval);
  periodicInterval = null;
  appStateSub?.remove();
  appStateSub = null;
  networkSub?.remove();
  networkSub = null;
  unsubscribeLocalWrite?.();
  unsubscribeLocalWrite = null;
}
