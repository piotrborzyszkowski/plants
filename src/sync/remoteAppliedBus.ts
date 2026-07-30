/**
 * Pub-sub for "a page of pulled changes just committed" — split out of
 * `syncEngine.ts` so other sync modules (the blob download reconciler)
 * can announce their own follow-up updates without importing the engine
 * itself and creating a cycle (engine → entityRegistry → blob fields →
 * engine).
 */
import type { SyncType } from './entityRegistry';

export type RemoteAppliedListener = (types: SyncType[]) => void;

const listeners = new Set<RemoteAppliedListener>();

/** Subscribed by the data contexts so a background pull refreshes the UI. */
export function onRemoteApplied(listener: RemoteAppliedListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function notifyRemoteApplied(types: Set<SyncType> | SyncType[]): void {
  const list = Array.from(types);
  if (list.length === 0) return;
  for (const listener of listeners) {
    try {
      listener(list);
    } catch (error) {
      console.warn('[remoteAppliedBus] listener threw:', error);
    }
  }
}

/** Test seam — fire a `remoteApplied` event without running a real sync. */
export function emitRemoteAppliedForTests(types: SyncType[]): void {
  notifyRemoteApplied(types);
}
