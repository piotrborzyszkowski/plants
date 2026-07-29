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

  // If no stored occurrences yet, generate local ones from reminders
  if (pending.length === 0 && reminders.length > 0) {
    const generated = generateOccurrencesForReminders(reminders, 60);
    await ReminderRepo.upsertOccurrences(generated);
    pending = generated
      .filter((o) => o.date >= (after ?? today))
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
  const tomorrow = new Date(currentDate);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const newDate = tomorrow.toISOString().slice(0, 10);
  return ReminderRepo.updateOccurrenceStatus(occurrenceId, 'pending', newDate);
}

export async function snoozeToNextWeek(
  occurrenceId: string,
  currentDate: string,
): Promise<ReminderOccurrence | null> {
  // TODO: POST /reminders/{occurrenceId}/snooze { type: "next_week" }
  const next = new Date(currentDate);
  next.setDate(next.getDate() + 7);
  const newDate = next.toISOString().slice(0, 10);
  return ReminderRepo.updateOccurrenceStatus(occurrenceId, 'pending', newDate);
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

/**
 * Create a whole care plan's worth of reminders at once.
 *
 * Nothing is written unless all of it is: the user accepted a schedule,
 * and half a schedule is a worse outcome than no schedule.
 */
export async function createReminders(
  inputs: CreateReminderInput[],
): Promise<Reminder[]> {
  if (!inputs.length) return [];
  const reminders = await ReminderRepo.createReminders(inputs);
  const occs = generateOccurrencesForReminders(reminders, 60);
  await ReminderRepo.upsertOccurrences(occs);
  return reminders;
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
      // Clamp the weeks, not the resulting days: a stored 0 used to
      // become a one-day interval, turning "every 0 weeks" into a daily
      // reminder rather than the weekly one it plainly means.
      const nWeeks = Math.max(1, Math.round(reminder.every_n_weeks ?? 1));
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
      // The contract allows 1–7 (AI contract §F3); clamp rather than
      // trust, since a stored reminder can be edited by hand.
      const timesPerWeek = Math.min(7, Math.max(1, reminder.times_per_week ?? 1));

      // Place exactly `timesPerWeek` days inside each week, spread as
      // evenly as seven days allow. Stepping by `floor(7 / n)` instead —
      // as this did — collapses 4, 5 and 6 times a week into a daily
      // reminder, so the reminder would keep a cadence its own label
      // denies.
      const offsets = Array.from({ length: timesPerWeek }, (_, k) =>
        Math.round((k * 7) / timesPerWeek),
      );

      for (let weekStart = 0; weekStart <= horizonDays; weekStart += 7) {
        for (const offset of offsets) {
          const dayIndex = weekStart + offset;
          if (dayIndex > horizonDays) break;

          const date = new Date(today);
          date.setDate(date.getDate() + dayIndex);
          if (!inSeason(date)) continue;

          occurrences.push({
            id: Crypto.randomUUID(),
            reminder_id: reminder.id,
            date: date.toISOString().slice(0, 10),
            time_of_day: timeOfDay,
            status: 'pending',
          });
        }
      }
    }
  }

  return occurrences.sort((a, b) =>
    `${a.date}${a.time_of_day}`.localeCompare(`${b.date}${b.time_of_day}`),
  );
}
