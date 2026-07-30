/**
 * `Reminder` ↔ wire `reminder`.
 *
 * A custom type, round-tripped verbatim — see `location.ts` for why a plain
 * spread is the whole codec. Occurrences (done/skipped status, snoozes) are
 * not synced in v1 — see docs/SYNC_PLAN.md §2.2 — only the reminder
 * definitions themselves.
 */
import type { Reminder } from '../../models';

export function reminderToWire(reminder: Reminder): Record<string, unknown> {
  const { id: _id, ...rest } = reminder;
  return { ...rest };
}

export function reminderFromWire(id: string, data: Record<string, unknown>): Reminder {
  return { id, ...data } as Reminder;
}
