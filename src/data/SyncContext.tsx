/**
 * SyncContext — the UI's one window onto `/v2/sync`.
 *
 * Deliberately thin: the engine and its triggers run regardless of whether
 * anything is mounted here, this just surfaces status for the Account
 * screen (docs/SYNC_PLAN.md §5.5 — "quiet by default, status has one
 * home") and exposes `syncNow()` for pull-to-refresh / a manual button.
 */
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { sync, onRemoteApplied } from '../sync/syncEngine';
import { startSyncTriggers } from '../sync/triggers';
import { onLocalWrite } from '../sync/localWriteBus';
import * as Journal from '../storage/syncJournal';
import { syncConfig } from '../sync/config';

export interface SyncContextValue {
  /** The `EXPO_PUBLIC_SYNC_ENABLED` master switch — hide sync UI entirely when false. */
  enabled: boolean;
  /** True while a manual `syncNow()` is in flight. Routine background syncs never set this. */
  syncing: boolean;
  /** ISO-8601 timestamp of the last fully-committed sync, or `null`. */
  lastSyncedAt: string | null;
  /** Local edits not yet acknowledged by the server. */
  pendingCount: number;
  /** True once a `403` has been seen — the account isn't entitled to backup. */
  backupUnavailable: boolean;
  /** Run a sync now and wait for it to finish (pull-to-refresh, a "Sync now" button). */
  syncNow: () => Promise<void>;
}

const SyncContext = createContext<SyncContextValue | null>(null);

export const SyncProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [syncing, setSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [backupUnavailable, setBackupUnavailable] = useState(false);

  const refreshStatus = useCallback(async () => {
    try {
      const [meta, dirty] = await Promise.all([Journal.getMeta(), Journal.listDirty()]);
      setLastSyncedAt(meta.lastSuccessAt);
      setPendingCount(dirty.length);
      setBackupUnavailable(meta.backupUnavailable);
    } catch (error) {
      console.warn('[SyncProvider] Failed to read sync status:', error);
    }
  }, []);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  // Wires the foreground/save/connectivity triggers once for the app's
  // lifetime. Started even when the flag is off — `sync()` itself is a
  // fast no-op in that case, so there is nothing to gate here.
  useEffect(() => startSyncTriggers(), []);

  // Status must reflect both a sync completing (pendingCount drops,
  // lastSyncedAt advances) and a local edit landing (pendingCount rises
  // immediately, not only after the next sync).
  useEffect(() => onRemoteApplied(() => void refreshStatus()), [refreshStatus]);
  useEffect(() => onLocalWrite(() => void refreshStatus()), [refreshStatus]);

  const syncNow = useCallback(async () => {
    setSyncing(true);
    try {
      await sync();
    } finally {
      setSyncing(false);
      await refreshStatus();
    }
  }, [refreshStatus]);

  const value = useMemo<SyncContextValue>(
    () => ({
      enabled: syncConfig.enabled,
      syncing,
      lastSyncedAt,
      pendingCount,
      backupUnavailable,
      syncNow,
    }),
    [syncing, lastSyncedAt, pendingCount, backupUnavailable, syncNow],
  );

  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
};

export function useSync(): SyncContextValue {
  const ctx = useContext(SyncContext);
  if (!ctx) {
    throw new Error('useSync must be used within a <SyncProvider>');
  }
  return ctx;
}
