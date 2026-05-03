/**
 * Reminder service — thin API layer for reminders.
 *
 * Maps backend fields into the view model and provides a clean interface
 * for all reminder-related operations. Replace the dummy implementations
 * here with real fetch() calls when the backend is ready.
 *
 * For now this delegates to the local repository so the UI works offline.
 */
import * as Crypto from 'expo-crypto';
import type {
  Reminder,
  ReminderOccurrence,
  CreateReminderInput,
  UpdateReminderInput,
} from '../models';
import * as ReminderRepo from '../storage/reminderRepository';

export const DEFAULT_REMINDER_TIME = '09:00';

// ──────────────────────── Upcoming occurrences ────────────────────

/** Fetch next N upcoming occurrences globally (across all plants). */
export async function fetchUpcomingOccurrences(
  limit = 20,
  after?: string,
): Promise<{ occurrences: ReminderOccurrence[]; reminders: Reminder[]; cursor?: string }> {
  // TODO: replace with GET /reminders/upcoming?limit=N&after=cursor
  const reminders = await ReminderRepo.getAllReminders();
  const allOccs = await ReminderRepo.getOccurrences();

  const today = new Date().toISOString().slice(0, 10);
  let pending = allOccs
    .filter((o) => o.status === 'pending' && o.date >= (after ?? today))
    .sort((a, b) => `${a.date}${a.time_of_day}`.localeCompare(`${b.date}${b.time_of_day}`));

  // Generate (or extend) occurrences when none exist or the horizon is running low
  const horizon30 = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  const nearFuturePending = allOccs.filter(
    (o) => o.status === 'pending' && o.date >= today && o.date <= horizon30,
  );
  const needsGeneration = (pending.length === 0 || nearFuturePending.length < 5) && reminders.length > 0;

  if (needsGeneration) {
    const generated = generateOccurrencesForReminders(reminders, 60);
    await ReminderRepo.upsertOccurrences(generated);
    const refreshed = await ReminderRepo.getOccurrences();
    pending = refreshed
      .filter((o) => o.status === 'pending' && o.date >= (after ?? today))
      .sort((a, b) => `${a.date}${a.time_of_day}`.localeCompare(`${b.date}${b.time_of_day}`))
      .slice(0, limit);
  } else {
    pending = pending.slice(0, limit);
  }

  const reminderIds = [...new Set(pending.map((o) => o.reminder_id))];
  const relevantReminders = reminders.filter((r) => reminderIds.includes(r.id));

  return { occurrences: pending, reminders: relevantReminders };
}

/** Fetch upcoming occurrences for a specific plant. */
export async function fetchPlantOccurrences(
  plantId: string,
  limit = 20,
): Promise<{ occurrences: ReminderOccurrence[]; reminders: Reminder[] }> {
  // TODO: replace with GET /plants/{id}/reminders/upcoming?limit=N
  const reminders = await ReminderRepo.getRemindersByPlantId(plantId);
  const reminderIds = reminders.map((r) => r.id);
  const allOccs = await ReminderRepo.getOccurrences(reminderIds);

  const today = new Date().toISOString().slice(0, 10);
  let pending = allOccs
    .filter((o) => o.status === 'pending' && o.date >= today)
    .sort((a, b) => `${a.date}${a.time_of_day}`.localeCompare(`${b.date}${b.time_of_day}`))
    .slice(0, limit);

  if (pending.length === 0 && reminders.length > 0) {
    const generated = generateOccurrencesForReminders(reminders, 60);
    await ReminderRepo.upsertOccurrences(generated);
    pending = generated.filter((o) => o.date >= today).slice(0, limit);
  }

  return { occurrences: pending, reminders };
}

/** Fetch all upcoming occurrences for the next N days (for notification scheduling). */
export async function fetchOccurrencesForNotifications(
  days = 60,
): Promise<{ occurrences: ReminderOccurrence[]; reminders: Reminder[] }> {
  const reminders = await ReminderRepo.getAllReminders();
  const allOccs = await ReminderRepo.getOccurrences();

  const today = new Date().toISOString().slice(0, 10);
  const horizon = new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);

  let pending = allOccs
    .filter((o) => o.status === 'pending' && o.date >= today && o.date <= horizon)
    .sort((a, b) => `${a.date}${a.time_of_day}`.localeCompare(`${b.date}${b.time_of_day}`));

  if (pending.length === 0 && reminders.length > 0) {
    const generated = generateOccurrencesForReminders(reminders, days);
    await ReminderRepo.upsertOccurrences(generated);
    pending = generated.filter((o) => o.date >= today && o.date <= horizon);
  }

  return { occurrences: pending, reminders };
}

// ──────────────────────── Occurrence actions ─────────────────────

export async function markDone(occurrenceId: string): Promise<ReminderOccurrence | null> {
  // TODO: POST /reminders/{occurrenceId}/done
  return ReminderRepo.updateOccurrenceStatus(occurrenceId, 'done');
}

export async function markSkipped(occurrenceId: string): Promise<ReminderOccurrence | null> {
  // TODO: POST /reminders/{occurrenceId}/skip
  return ReminderRepo.updateOccurrenceStatus(occurrenceId, 'skipped');
}

export async function snoozeToTomorrow(
  occurrenceId: string,
  currentDate: string,
): Promise<ReminderOccurrence | null> {
  // TODO: POST /reminders/{occurrenceId}/snooze { type: "tomorrow" }
  const newDate = addDaysToDateString(currentDate, 1);
  return ReminderRepo.updateOccurrenceStatus(occurrenceId, 'pending', newDate);
}

export async function snoozeToNextWeek(
  occurrenceId: string,
  currentDate: string,
): Promise<ReminderOccurrence | null> {
  // TODO: POST /reminders/{occurrenceId}/snooze { type: "next_week" }
  const newDate = addDaysToDateString(currentDate, 7);
  return ReminderRepo.updateOccurrenceStatus(occurrenceId, 'pending', newDate);
}

/** Add N days to a "YYYY-MM-DD" string without timezone drift. */
function addDaysToDateString(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(y, m - 1, d + days);
  const yy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

// ──────────────────────── Reminder CRUD ──────────────────────────

export async function createReminder(input: CreateReminderInput): Promise<Reminder> {
  // TODO: POST /plants/{id}/reminders
  const reminder = await ReminderRepo.createReminder(input);
  // generate occurrences for the new reminder
  const occs = generateOccurrencesForReminders([reminder], 60);
  await ReminderRepo.upsertOccurrences(occs);
  return reminder;
}

export async function editReminder(
  id: string,
  changes: UpdateReminderInput,
): Promise<Reminder | null> {
  // TODO: PUT /reminders/{id}
  return ReminderRepo.updateReminder(id, changes);
}

// ──────────────────────── Local occurrence generation ────────────
// Used as a fallback when the backend hasn't returned occurrences yet.

export function generateOccurrencesForReminders(
  reminders: Reminder[],
  horizonDays: number,
): ReminderOccurrence[] {
  const occurrences: ReminderOccurrence[] = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  for (const reminder of reminders) {
    if (!reminder.active) continue;

    const timeOfDay = reminder.time_of_day ?? DEFAULT_REMINDER_TIME;
    const [startMM, startDD] = reminder.start_month_day.split('-').map(Number);
    const [endMM, endDD] = reminder.end_month_day.split('-').map(Number);

    const inSeason = (date: Date): boolean => {
      const m = date.getMonth() + 1;
      const d = date.getDate();
      const dayOfYear = m * 100 + d;
      const seasonStart = startMM * 100 + startDD;
      const seasonEnd = endMM * 100 + endDD;
      if (seasonStart <= seasonEnd) {
        return dayOfYear >= seasonStart && dayOfYear <= seasonEnd;
      }
      // wraps around year-end
      return dayOfYear >= seasonStart || dayOfYear <= seasonEnd;
    };

    if (reminder.pattern_type === 'EVERY_N_WEEKS') {
      const nWeeks = reminder.every_n_weeks ?? 1;
      const intervalDays = nWeeks * 7;
      let cursor = new Date(today);
      while (cursor <= new Date(today.getTime() + horizonDays * 86400000)) {
        if (inSeason(cursor)) {
          occurrences.push({
            id: Crypto.randomUUID(),
            reminder_id: reminder.id,
            date: cursor.toISOString().slice(0, 10),
            time_of_day: timeOfDay,
            status: 'pending',
          });
        }
        cursor.setDate(cursor.getDate() + intervalDays);
      }
    } else if (reminder.pattern_type === 'TIMES_PER_WEEK') {
      const timesPerWeek = reminder.times_per_week ?? 1;
      // spread evenly; clamp to 1 to prevent an infinite loop when timesPerWeek >= 8
      const intervalDays = Math.max(1, Math.floor(7 / timesPerWeek));
      let cursor = new Date(today);
      while (cursor <= new Date(today.getTime() + horizonDays * 86400000)) {
        if (inSeason(cursor)) {
          occurrences.push({
            id: Crypto.randomUUID(),
            reminder_id: reminder.id,
            date: cursor.toISOString().slice(0, 10),
            time_of_day: timeOfDay,
            status: 'pending',
          });
        }
        cursor.setDate(cursor.getDate() + intervalDays);
      }
    }
  }

  return occurrences.sort((a, b) =>
    `${a.date}${a.time_of_day}`.localeCompare(`${b.date}${b.time_of_day}`),
  );
}
