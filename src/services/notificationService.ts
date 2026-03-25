/**
 * Notification service — schedules local OS notifications for reminder occurrences.
 *
 * Uses expo-notifications to schedule, cancel, and handle notifications.
 * Deep-links to the appropriate reminder context on tap.
 */
import * as Notifications from 'expo-notifications';
import type { Reminder, ReminderOccurrence } from '../models';
import { DEFAULT_REMINDER_TIME } from './reminderService';

// Configure how notifications are presented while the app is in foreground
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function requestNotificationPermissions(): Promise<boolean> {
  const { status: existing } = await Notifications.getPermissionsAsync();
  if (existing === 'granted') return true;
  const { status } = await Notifications.requestPermissionsAsync();
  return status === 'granted';
}

/**
 * Schedule local notifications for upcoming pending occurrences.
 * Cancels all existing scheduled notifications first, then re-schedules.
 */
export async function scheduleNotificationsForOccurrences(
  occurrences: ReminderOccurrence[],
  reminders: Reminder[],
): Promise<void> {
  const granted = await requestNotificationPermissions();
  if (!granted) return;

  // Cancel all previously scheduled notifications
  await Notifications.cancelAllScheduledNotificationsAsync();

  const reminderMap = new Map(reminders.map((r) => [r.id, r]));
  const now = new Date();

  for (const occ of occurrences) {
    if (occ.status !== 'pending') continue;

    const reminder = reminderMap.get(occ.reminder_id);
    if (!reminder || !reminder.active) continue;

    const [hours, minutes] = (occ.time_of_day ?? DEFAULT_REMINDER_TIME)
      .split(':')
      .map(Number);
    const [year, month, day] = occ.date.split('-').map(Number);

    const triggerDate = new Date(year, month - 1, day, hours, minutes, 0);
    if (triggerDate <= now) continue;

    try {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: reminder.short_name,
          body: `${reminder.plant_name} · ${formatCategory(reminder.category)}`,
          data: {
            occurrenceId: occ.id,
            reminderId: reminder.id,
            plantId: reminder.plant_id,
            type: 'reminder',
          },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: triggerDate,
        },
      });
    } catch (err) {
      console.warn('[Notifications] Failed to schedule:', occ.id, err);
    }
  }
}

/** Cancel all scheduled reminder notifications. */
export async function cancelAllReminderNotifications(): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync();
}

/** Cancel the scheduled notification for a specific occurrence (by matching data). */
export async function cancelNotificationForOccurrence(occurrenceId: string): Promise<void> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  for (const n of scheduled) {
    if (n.content.data?.occurrenceId === occurrenceId) {
      await Notifications.cancelScheduledNotificationAsync(n.identifier);
    }
  }
}

function formatCategory(category: string): string {
  switch (category) {
    case 'watering': return 'Watering';
    case 'fertilizing': return 'Fertilizing';
    case 'pruning': return 'Pruning';
    case 'winter_maintenance': return 'Winter maintenance';
    default: return 'Reminder';
  }
}
