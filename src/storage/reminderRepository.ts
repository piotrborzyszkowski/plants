/**
 * Reminder repository — local CRUD backed by AsyncStorage.
 *
 * Used as a local cache/offline store. In production the source of truth
 * is the backend; this layer mirrors what the API returns so the UI can
 * work offline and support optimistic updates.
 */
import * as Crypto from 'expo-crypto';
import type {
  Reminder,
  ReminderOccurrence,
  CreateReminderInput,
  UpdateReminderInput,
} from '../models';
import { getItem, setItem } from './asyncStorageClient';
import { ensureCurrentSchema } from './schemaVersion';

const REMINDERS_KEY = 'reminders';
const OCCURRENCES_KEY = 'reminder_occurrences';

// ──────────────────────── Helpers ────────────────────────────────

async function readReminders(): Promise<Reminder[]> {
  // Data written at another schema version is dropped rather than read
  // back at the wrong shape.
  await ensureCurrentSchema();
  return (await getItem<Reminder[]>(REMINDERS_KEY)) ?? [];
}

async function writeReminders(reminders: Reminder[]): Promise<void> {
  await ensureCurrentSchema();
  await setItem(REMINDERS_KEY, reminders);
}

async function readOccurrences(): Promise<ReminderOccurrence[]> {
  await ensureCurrentSchema();
  return (await getItem<ReminderOccurrence[]>(OCCURRENCES_KEY)) ?? [];
}

async function writeOccurrences(occurrences: ReminderOccurrence[]): Promise<void> {
  await ensureCurrentSchema();
  await setItem(OCCURRENCES_KEY, occurrences);
}

// ──────────────────────── Reminders ──────────────────────────────

export async function getAllReminders(): Promise<Reminder[]> {
  return readReminders();
}

export async function getRemindersByPlantId(plantId: string): Promise<Reminder[]> {
  const all = await readReminders();
  return all.filter((r) => r.plant_id === plantId);
}

export async function getReminderById(id: string): Promise<Reminder | null> {
  const all = await readReminders();
  return all.find((r) => r.id === id) ?? null;
}

export async function createReminder(input: CreateReminderInput): Promise<Reminder> {
  const now = new Date().toISOString();
  const reminder: Reminder = {
    id: Crypto.randomUUID(),
    ...input,
    createdAt: now,
    updatedAt: now,
  };
  const all = await readReminders();
  all.push(reminder);
  await writeReminders(all);
  return reminder;
}

/**
 * Create several reminders in one write.
 *
 * Used by the care plan, where a half-inserted plan is worse than none:
 * the user accepted *a schedule*, not a subset of one. One read and one
 * write make the batch all-or-nothing.
 */
export async function createReminders(
  inputs: CreateReminderInput[],
): Promise<Reminder[]> {
  const now = new Date().toISOString();
  const reminders: Reminder[] = inputs.map((input) => ({
    id: Crypto.randomUUID(),
    ...input,
    createdAt: now,
    updatedAt: now,
  }));
  const all = await readReminders();
  await writeReminders([...all, ...reminders]);
  return reminders;
}

export async function updateReminder(
  id: string,
  changes: UpdateReminderInput,
): Promise<Reminder | null> {
  const all = await readReminders();
  const idx = all.findIndex((r) => r.id === id);
  if (idx === -1) return null;
  const updated: Reminder = {
    ...all[idx],
    ...changes,
    updatedAt: new Date().toISOString(),
  };
  all[idx] = updated;
  await writeReminders(all);
  return updated;
}

export async function deleteReminder(id: string): Promise<boolean> {
  const all = await readReminders();
  const filtered = all.filter((r) => r.id !== id);
  if (filtered.length === all.length) return false;
  await writeReminders(filtered);
  // also remove associated occurrences
  const occs = await readOccurrences();
  await writeOccurrences(occs.filter((o) => o.reminder_id !== id));
  return true;
}

// ──────────────────────── Occurrences ────────────────────────────

export async function getOccurrences(reminderIds?: string[]): Promise<ReminderOccurrence[]> {
  const all = await readOccurrences();
  if (!reminderIds) return all;
  return all.filter((o) => reminderIds.includes(o.reminder_id));
}

export async function getOccurrencesByPlantReminders(
  plantId: string,
): Promise<ReminderOccurrence[]> {
  const reminders = await getRemindersByPlantId(plantId);
  const ids = reminders.map((r) => r.id);
  return getOccurrences(ids);
}

export async function upsertOccurrences(
  occurrences: ReminderOccurrence[],
): Promise<void> {
  const existing = await readOccurrences();
  const existingMap = new Map(existing.map((o) => [o.id, o]));
  for (const occ of occurrences) {
    existingMap.set(occ.id, occ);
  }
  await writeOccurrences(Array.from(existingMap.values()));
}

export async function updateOccurrenceStatus(
  id: string,
  status: ReminderOccurrence['status'],
  newDate?: string,
): Promise<ReminderOccurrence | null> {
  const all = await readOccurrences();
  const idx = all.findIndex((o) => o.id === id);
  if (idx === -1) return null;
  const updated: ReminderOccurrence = {
    ...all[idx],
    status,
    ...(newDate ? { date: newDate } : {}),
  };
  all[idx] = updated;
  await writeOccurrences(all);
  return updated;
}

export async function clearOccurrences(): Promise<void> {
  await writeOccurrences([]);
}
