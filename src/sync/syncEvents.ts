/**
 * The two things the rest of the app wants to hear from the sync engine.
 * Split out of `syncEngine.ts` so other sync modules (the blob download
 * reconciler) can announce their own follow-up updates without importing
 * the engine and creating a cycle (engine → entityRegistry → blob fields
 * → engine).
 *
 * They are genuinely two signals, not one:
 *
 * - **`remoteApplied`** — *domain data* changed under the UI's feet. The
 *   data contexts re-read their repositories. Fires only when a pull
 *   actually applied something.
 * - **`syncStateChanged`** — the *sync bookkeeping* changed: a push was
 *   acknowledged, the watermark moved, the entitlement latch flipped.
 *   No domain row need have changed at all. `SyncContext` refreshes its
 *   status line from this. A push-only cycle emits exactly this and no
 *   `remoteApplied`, which is why one listener cannot serve both — with
 *   only the first, the Account screen would keep claiming "3 changes
 *   waiting to upload" long after they were uploaded.
 */
import type { SyncType } from './entityRegistry';

export type RemoteAppliedListener = (types: SyncType[]) => void;
export type SyncStateChangedListener = () => void;

const remoteAppliedListeners = new Set<RemoteAppliedListener>();
const syncStateChangedListeners = new Set<SyncStateChangedListener>();

/** Subscribed by the data contexts so a background pull refreshes the UI. */
export function onRemoteApplied(listener: RemoteAppliedListener): () => void {
  remoteAppliedListeners.add(listener);
  return () => remoteAppliedListeners.delete(listener);
}

/** Subscribed by `SyncContext` so the status line reflects reality. */
export function onSyncStateChanged(listener: SyncStateChangedListener): () => void {
  syncStateChangedListeners.add(listener);
  return () => syncStateChangedListeners.delete(listener);
}

export function notifyRemoteApplied(types: Set<SyncType> | SyncType[]): void {
  const list = Array.from(types);
  if (list.length === 0) return;
  for (const listener of remoteAppliedListeners) {
    try {
      listener(list);
    } catch (error) {
      console.warn('[syncEvents] remoteApplied listener threw:', error);
    }
  }
}

export function notifySyncStateChanged(): void {
  for (const listener of syncStateChangedListeners) {
    try {
      listener();
    } catch (error) {
      console.warn('[syncEvents] syncStateChanged listener threw:', error);
    }
  }
}

/** Test seam — fire a `remoteApplied` event without running a real sync. */
export function emitRemoteAppliedForTests(types: SyncType[]): void {
  notifyRemoteApplied(types);
}
