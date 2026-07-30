/**
 * Fire-and-forget notification that a repository committed a local change.
 *
 * Repositories call {@link emitLocalWrite} after a successful mutation; the
 * save-triggered sync (§5.2 of the sync plan) subscribes and debounces.
 * Deliberately not an async hook — a mutator must resolve as soon as its own
 * write is done, never waiting on anything sync-shaped.
 */

export type SyncEntityType = 'area' | 'plant' | 'location' | 'reminder';

type Listener = (type: SyncEntityType) => void;

const listeners = new Set<Listener>();

export function onLocalWrite(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function emitLocalWrite(type: SyncEntityType): void {
  for (const listener of listeners) {
    try {
      listener(type);
    } catch (error) {
      console.warn('[localWriteBus] listener threw:', error);
    }
  }
}
