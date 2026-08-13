/**
 * RemindersContext — React context for reminder state management.
 *
 * Provides the upcoming occurrences list, reminder CRUD operations,
 * and optimistic UI updates for occurrence actions (done, skip, snooze).
 */
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState } from 'react-native';
import type {
  Reminder,
  ReminderOccurrence,
  CreateReminderInput,
  UpdateReminderInput,
} from '../models';
import * as ReminderService from '../services/reminderService';
import * as NotificationService from '../services/notificationService';
import { onRemoteApplied } from '../sync/syncEngine';

// ──────────────────────── Context shape ──────────────────────────

export interface RemindersContextValue {
  /** Whether we have any active reminders (drives landing screen logic). */
  hasActiveReminders: boolean;
  /** Globally upcoming occurrences */
  upcomingOccurrences: ReminderOccurrence[];
  /** All reminders fetched (needed to look up details for occurrences) */
  reminders: Reminder[];
  /** Whether the initial load is in progress */
  loading: boolean;
  /** Load more upcoming occurrences (pagination) */
  loadMore: () => Promise<void>;
  hasMore: boolean;

  // ── Occurrence actions (optimistic) ──
  markDone: (occurrenceId: string) => Promise<void>;
  markSkipped: (occurrenceId: string) => Promise<void>;
  snoozeToTomorrow: (occurrenceId: string) => Promise<void>;
  snoozeToNextWeek: (occurrenceId: string) => Promise<void>;

  // ── Reminder CRUD ──
  createReminder: (input: CreateReminderInput) => Promise<Reminder>;
  /** Insert several at once, all or nothing. Used by the care plan. */
  createReminders: (inputs: CreateReminderInput[]) => Promise<Reminder[]>;
  editReminder: (id: string, changes: UpdateReminderInput) => Promise<Reminder | null>;

  // ── Plant-specific occurrences ──
  fetchPlantOccurrences: (
    plantId: string,
  ) => Promise<{ occurrences: ReminderOccurrence[]; reminders: Reminder[] }>;

  /** Re-fetch everything from the service layer. */
  refresh: () => Promise<void>;
}

const RemindersContext = createContext<RemindersContextValue | null>(null);

// ──────────────────────── Provider ───────────────────────────────

const PAGE_SIZE = 20;

export const RemindersProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [upcomingOccurrences, setUpcomingOccurrences] = useState<ReminderOccurrence[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [loading, setLoading] = useState(true);
  const [cursor, setCursor] = useState<string | undefined>(undefined);
  const [hasMore, setHasMore] = useState(true);
  const appState = useRef(AppState.currentState);

  const refreshNotifications = useCallback(async () => {
    try {
      const { occurrences, reminders: rems } =
        await ReminderService.fetchOccurrencesForNotifications(60);
      await NotificationService.scheduleNotificationsForOccurrences(occurrences, rems);
    } catch (err) {
      console.warn('[Reminders] Failed to schedule notifications:', err);
    }
  }, []);

  const loadOccurrencesAndReminders = useCallback(async () => {
    const { occurrences, reminders: rems } =
      await ReminderService.fetchUpcomingOccurrences(PAGE_SIZE);
    setUpcomingOccurrences(occurrences);
    setReminders(rems);
    setCursor(occurrences[occurrences.length - 1]?.date);
    setHasMore(occurrences.length === PAGE_SIZE);
    await refreshNotifications();
  }, [refreshNotifications]);

  const loadInitial = useCallback(async () => {
    setLoading(true);
    try {
      await loadOccurrencesAndReminders();
    } catch (err) {
      console.error('[Reminders] Failed to load:', err);
    } finally {
      setLoading(false);
    }
  }, [loadOccurrencesAndReminders]);

  // Same read as `loadInitial`, but for a background sync pulling in a
  // reminder from another device — never toggles `loading`, or every
  // screen would flash a spinner each time a sync happened to run.
  const refreshSilently = useCallback(async () => {
    try {
      await loadOccurrencesAndReminders();
    } catch (err) {
      console.error('[Reminders] Failed to refresh after a remote sync:', err);
    }
  }, [loadOccurrencesAndReminders]);

  useEffect(() => {
    loadInitial();
  }, [loadInitial]);

  // Re-fetch when the app comes to foreground
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (appState.current.match(/inactive|background/) && nextState === 'active') {
        loadInitial();
      }
      appState.current = nextState;
    });
    return () => sub.remove();
  }, [loadInitial]);

  // A pulled reminder must actually get scheduled locally, or a reminder
  // created on another device silently never fires here.
  useEffect(
    () =>
      onRemoteApplied((types) => {
        if (types.includes('reminder')) void refreshSilently();
      }),
    [refreshSilently],
  );

  const loadMore = useCallback(async () => {
    if (!hasMore) return;
    try {
      const { occurrences, reminders: rems } =
        await ReminderService.fetchUpcomingOccurrences(PAGE_SIZE, cursor);
      setUpcomingOccurrences((prev) => {
        const existingIds = new Set(prev.map((o) => o.id));
        const newOccs = occurrences.filter((o) => !existingIds.has(o.id));
        return [...prev, ...newOccs];
      });
      setReminders((prev) => {
        const existingIds = new Set(prev.map((r) => r.id));
        const newRems = rems.filter((r) => !existingIds.has(r.id));
        return [...prev, ...newRems];
      });
      setCursor(occurrences[occurrences.length - 1]?.date);
      setHasMore(occurrences.length === PAGE_SIZE);
    } catch (err) {
      console.error('[Reminders] Failed to load more:', err);
    }
  }, [hasMore, cursor]);

  // ── Optimistic occurrence actions ──

  const applyOptimisticUpdate = useCallback(
    (occurrenceId: string, update: Partial<ReminderOccurrence>) => {
      setUpcomingOccurrences((prev) =>
        prev.map((o) => (o.id === occurrenceId ? { ...o, ...update } : o)),
      );
    },
    [],
  );

  const removeOccurrence = useCallback((occurrenceId: string) => {
    setUpcomingOccurrences((prev) => prev.filter((o) => o.id !== occurrenceId));
  }, []);

  const markDone = useCallback(
    async (occurrenceId: string) => {
      removeOccurrence(occurrenceId);
      try {
        await ReminderService.markDone(occurrenceId);
        await NotificationService.cancelNotificationForOccurrence(occurrenceId);
      } catch (err) {
        console.error('[Reminders] markDone failed:', err);
        await loadInitial();
      }
    },
    [removeOccurrence, loadInitial],
  );

  const markSkipped = useCallback(
    async (occurrenceId: string) => {
      removeOccurrence(occurrenceId);
      try {
        await ReminderService.markSkipped(occurrenceId);
        await NotificationService.cancelNotificationForOccurrence(occurrenceId);
      } catch (err) {
        console.error('[Reminders] markSkipped failed:', err);
        await loadInitial();
      }
    },
    [removeOccurrence, loadInitial],
  );

  const snoozeToTomorrow = useCallback(
    async (occurrenceId: string) => {
      const occ = upcomingOccurrences.find((o) => o.id === occurrenceId);
      if (!occ) return;
      const tomorrow = new Date(occ.date);
      tomorrow.setDate(tomorrow.getDate() + 1);
      const newDate = tomorrow.toISOString().slice(0, 10);
      applyOptimisticUpdate(occurrenceId, { date: newDate });
      try {
        await ReminderService.snoozeToTomorrow(occurrenceId, occ.date);
        await refreshNotifications();
      } catch (err) {
        console.error('[Reminders] snoozeToTomorrow failed:', err);
        await loadInitial();
      }
    },
    [upcomingOccurrences, applyOptimisticUpdate, refreshNotifications, loadInitial],
  );

  const snoozeToNextWeek = useCallback(
    async (occurrenceId: string) => {
      const occ = upcomingOccurrences.find((o) => o.id === occurrenceId);
      if (!occ) return;
      const next = new Date(occ.date);
      next.setDate(next.getDate() + 7);
      const newDate = next.toISOString().slice(0, 10);
      applyOptimisticUpdate(occurrenceId, { date: newDate });
      try {
        await ReminderService.snoozeToNextWeek(occurrenceId, occ.date);
        await refreshNotifications();
      } catch (err) {
        console.error('[Reminders] snoozeToNextWeek failed:', err);
        await loadInitial();
      }
    },
    [upcomingOccurrences, applyOptimisticUpdate, refreshNotifications, loadInitial],
  );

  // ── Reminder CRUD ──

  const createReminder = useCallback(
    async (input: CreateReminderInput): Promise<Reminder> => {
      const reminder = await ReminderService.createReminder(input);
      setReminders((prev) => [...prev, reminder]);
      await loadInitial();
      return reminder;
    },
    [loadInitial],
  );

  const createReminders = useCallback(
    async (inputs: CreateReminderInput[]): Promise<Reminder[]> => {
      const created = await ReminderService.createReminders(inputs);
      setReminders((prev) => [...prev, ...created]);
      // One refresh for the whole batch, not one per reminder.
      await loadInitial();
      return created;
    },
    [loadInitial],
  );

  const editReminder = useCallback(
    async (id: string, changes: UpdateReminderInput): Promise<Reminder | null> => {
      const updated = await ReminderService.editReminder(id, changes);
      if (updated) {
        setReminders((prev) => prev.map((r) => (r.id === id ? updated : r)));
      }
      return updated;
    },
    [],
  );

  const fetchPlantOccurrences = useCallback(
    (plantId: string) => ReminderService.fetchPlantOccurrences(plantId),
    [],
  );

  // ── Derived ──

  const hasActiveReminders = useMemo(
    () => reminders.some((r) => r.active),
    [reminders],
  );

  const value = useMemo<RemindersContextValue>(
    () => ({
      hasActiveReminders,
      upcomingOccurrences,
      reminders,
      loading,
      loadMore,
      hasMore,
      markDone,
      markSkipped,
      snoozeToTomorrow,
      snoozeToNextWeek,
      createReminder,
      createReminders,
      editReminder,
      fetchPlantOccurrences,
      refresh: loadInitial,
    }),
    [
      hasActiveReminders,
      upcomingOccurrences,
      reminders,
      loading,
      loadMore,
      hasMore,
      markDone,
      markSkipped,
      snoozeToTomorrow,
      snoozeToNextWeek,
      createReminder,
      createReminders,
      editReminder,
      fetchPlantOccurrences,
      loadInitial,
    ],
  );

  return <RemindersContext.Provider value={value}>{children}</RemindersContext.Provider>;
};

// ──────────────────────── Hook ───────────────────────────────────

export function useReminders(): RemindersContextValue {
  const ctx = useContext(RemindersContext);
  if (!ctx) {
    throw new Error('useReminders must be used within a <RemindersProvider>');
  }
  return ctx;
}
