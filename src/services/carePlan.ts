/**
 * Turning a stored care profile into reminders.
 *
 * The server writes the plan (F3 `/v2/ai/care-plan`) and is authoritative
 * for what it contains. Two things it *cannot* express are added here,
 * both derived locally from the profile at no AI cost:
 *
 * - **the establishment phase**, which is dated from `plantedAt` — a
 *   per-plant absolute date the reminder model's month-day windows have
 *   no way to encode as a general rule;
 * - **an explanation for absent watering**, when rainfall covers an
 *   established outdoor plant. A plan with no watering reminder reads as
 *   a bug unless it says why.
 */

import { environment } from '../config';
import { carePlanReminderToInput, generateCarePlan } from '../api';
import type { CarePlanReminder, LocalConditions, PlantProfile } from '../api';
import type {
  Area,
  CreateReminderInput,
  Plant,
  Reminder,
  ReminderPatternType,
} from '../models';
import { buildWateringSchedule, isOutdoors } from './wateringSchedule';
import { profileWithOverrides } from './plantCare';

export interface CarePlan {
  /** The server's own 2–4 sentence summary. Shown verbatim. */
  summary: string;
  reminders: CreateReminderInput[];
  /**
   * Why there is no routine watering reminder, when there isn't one.
   * `null` when watering is scheduled as normal.
   */
  suppressedReason: string | null;
}

// ── Cadence mapping ────────────────────────────────────────────────

/**
 * A cadence in days, in the two patterns the API defines.
 *
 * The contract's own vocabulary decides the shape: `TIMES_PER_WEEK`
 * carries 1–7 and covers anything up to weekly, `EVERY_N_WEEKS` covers
 * everything longer. Both are exact at their natural values, and the
 * occurrence generator honours the frequency as written.
 *
 * A sub-weekly cadence becomes a frequency — `7 / days` — rounded to a
 * whole number of times per week, with halves falling **down**. That
 * bias is deliberate: five days becomes weekly rather than twice-weekly,
 * because watering too often rots roots, which is the harder mistake to
 * recover from.
 */
export function cadenceToPattern(
  everyNDays: number,
): Pick<CreateReminderInput, 'pattern_type' | 'every_n_weeks' | 'times_per_week'> {
  const days = Math.max(1, Math.round(everyNDays));

  if (days <= 7) {
    // 7/days is the frequency; rounding half-down keeps a 5-day cadence
    // at once a week rather than promoting it to twice.
    const timesPerWeek = Math.min(7, Math.max(1, Math.ceil(7 / days - 0.5)));
    return {
      pattern_type: 'TIMES_PER_WEEK' as ReminderPatternType,
      times_per_week: timesPerWeek,
    };
  }

  return {
    pattern_type: 'EVERY_N_WEEKS' as ReminderPatternType,
    every_n_weeks: Math.max(1, Math.round(days / 7)),
  };
}

/**
 * How a pattern reads in a sentence.
 *
 * Taken from the pattern that will actually be scheduled, not from the
 * ideal cadence it was rounded from — a reminder whose description says
 * "every 5 days" while it fires weekly is the exact mismatch this
 * module exists to avoid.
 */
export function describePattern(
  pattern: Pick<CreateReminderInput, 'pattern_type' | 'every_n_weeks' | 'times_per_week'>,
): string {
  if (pattern.pattern_type === 'TIMES_PER_WEEK') {
    const times = pattern.times_per_week ?? 1;
    if (times >= 7) return 'every day';
    if (times === 1) return 'once a week';
    return `${times} times a week`;
  }
  const weeks = pattern.every_n_weeks ?? 1;
  return weeks === 1 ? 'every week' : `every ${weeks} weeks`;
}

// ── Establishment window ───────────────────────────────────────────

function toMonthDay(date: Date): string {
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${month}-${day}`;
}

/**
 * The denser first-season watering reminder for a plant that is in the
 * ground and still establishing.
 *
 * Returns `null` when it does not apply — not planted yet, no
 * establishment period in the profile, or the period has already
 * passed. The window is concrete (planting date → planting date + the
 * profile's weeks) rather than seasonal, which is the whole reason this
 * cannot come from the server.
 */
export function buildEstablishmentReminder(
  plant: Pick<Plant, 'id' | 'name' | 'plantedAt'>,
  profile: PlantProfile,
  outdoors: boolean,
  now: Date = new Date(),
): CreateReminderInput | null {
  const schedule = buildWateringSchedule(profile.watering, outdoors);
  if (!schedule.establishment || !plant.plantedAt) return null;

  const planted = new Date(plant.plantedAt);
  if (Number.isNaN(planted.getTime())) return null;

  const end = new Date(planted);
  end.setDate(end.getDate() + schedule.establishment.weeks * 7);
  if (end <= now) return null;

  const pattern = cadenceToPattern(schedule.establishment.everyNDays);

  return {
    plant_id: plant.id,
    plant_name: plant.name,
    category: 'watering',
    short_name: 'Water while establishing',
    description:
      `Newly planted, so water ${describePattern(pattern)} for its first ` +
      `${schedule.establishment.weeks} weeks — its roots have not reached ` +
      'out into the soil yet.',
    ...pattern,
    // Runs from the day it went in, not from the start of a season.
    start_month_day: toMonthDay(planted),
    end_month_day: toMonthDay(end),
    time_of_day: '09:00',
    active: true,
  };
}

// ── Plan assembly ──────────────────────────────────────────────────

/**
 * A record without its on-device photo paths.
 *
 * `file:///…` URIs are meaningless to the API and only add weight to a
 * prompt, so they never leave the device.
 */
function withoutLocalUris(
  record: Plant | Area,
  profile?: PlantProfile,
): Record<string, unknown> {
  const { photoUris: _photos, voiceNoteUris: _audio, photoUri: _photo, ...rest } =
    record as Plant & Area;
  return profile ? { ...rest, profile } : { ...rest };
}

export interface BuildCarePlanArgs {
  plant: Plant;
  area?: Area | null;
  existingReminders?: Reminder[];
  conditions?: LocalConditions | null;
  now?: Date;
}

/**
 * Fetch a care plan for a plant and return it ready to insert.
 *
 * Requires `plant.care` — the contract's `plant` field is meant to carry
 * the v4 profile, and without it the reminders the user gets need not
 * match the care they were shown.
 */
export async function buildCarePlan({
  plant,
  area,
  existingReminders,
  conditions,
  now = new Date(),
}: BuildCarePlanArgs): Promise<CarePlan> {
  if (!plant.care) {
    throw new Error('buildCarePlan needs a plant with a stored care profile.');
  }

  // The contract treats a supplied `watering` block as authoritative,
  // so the user's own cadence has to be the one that goes up — else
  // they correct the schedule and the model hands the old one back.
  const profile = profileWithOverrides(plant.care, plant.careOverrides);
  const outdoors = isOutdoors(conditions);

  const response = environment.features.aiAnalysis
    ? await generateCarePlan({
        // The profile goes up inside `plant`, as the contract specifies.
        // Local file URIs are stripped: they mean nothing off this
        // device and are only weight in the prompt.
        plant: withoutLocalUris(plant, profile),
        area: area ? withoutLocalUris(area) : null,
        existingReminders,
        conditions: conditions ?? undefined,
      })
    : dummyPlan(profile);

  const reminders = response.reminders.map((reminder) =>
    carePlanReminderToInput(reminder, plant),
  );

  const establishment = buildEstablishmentReminder(plant, profile, outdoors, now);
  if (establishment) reminders.push(establishment);

  const schedule = buildWateringSchedule(profile.watering, outdoors);
  const hasRoutineWatering = response.reminders.some((r) => r.category === 'watering');

  return {
    summary: response.plan_summary,
    reminders,
    // Only explain the absence when there genuinely is one.
    suppressedReason:
      !hasRoutineWatering && schedule.suppressedReason ? schedule.suppressedReason : null,
  };
}

// ── Dummy plan (Alpha1) ────────────────────────────────────────────

/** Shaped from the profile so local-only builds stay coherent. */
function dummyPlan(profile: PlantProfile): {
  plan_summary: string;
  reminders: CarePlanReminder[];
} {
  const reminders: CarePlanReminder[] = [];

  if (!profile.watering.rainfallSufficientWhenEstablished) {
    reminders.push({
      category: 'watering',
      short_name: 'Water',
      description: profile.watering.checkBeforeWatering,
      pattern_type: 'TIMES_PER_WEEK',
      every_n_weeks: null,
      times_per_week: 1,
      start_month_day: '03-01',
      end_month_day: '10-31',
      time_of_day: '09:00',
    });
  }

  if (profile.pruning) {
    reminders.push({
      category: 'pruning',
      short_name: 'Prune',
      description: profile.pruning.note,
      pattern_type: 'EVERY_N_WEEKS',
      every_n_weeks: 52,
      times_per_week: null,
      start_month_day: '04-01',
      end_month_day: '04-30',
      time_of_day: '10:00',
    });
  }

  return {
    plan_summary:
      'A light schedule built from this plant\'s care profile: watering ' +
      'through the growing season, and the seasonal jobs it needs.',
    reminders,
  };
}
