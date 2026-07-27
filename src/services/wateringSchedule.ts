/**
 * Turning a profile's `watering` block into something schedulable.
 *
 * Three fields in the contract change what should be scheduled, and all
 * three are easy to miss — getting any of them wrong produces a reminder
 * that is actively wrong rather than merely absent (AI contract §9.1):
 *
 * - `winterFactor` multiplies the **interval**, not the frequency, and
 *   `0` means *suspend* — never "every 0 days";
 * - `establishmentWeeks` is a denser first season for a newly planted
 *   specimen, not the steady-state cadence;
 * - `rainfallSufficientWhenEstablished` means an established outdoor
 *   plant needs no routine watering at all in this climate.
 */

import type { LocalConditions, WateringSpec } from '../api';

/** A watering cadence expressed in days between waterings. */
export interface WateringPhase {
  /** Days between waterings. Always >= 1 when scheduled. */
  everyNDays: number;
  /** Why this phase exists, for the UI to explain itself. */
  reason: 'establishment' | 'routine' | 'winter';
}

export interface WateringSchedule {
  /**
   * The denser first-season cadence, when the plant is still
   * establishing. `null` when the profile gives no establishment period.
   */
  establishment: (WateringPhase & { weeks: number }) | null;
  /**
   * The steady-state cadence, or `null` when no routine watering should
   * be scheduled at all (rainfall is sufficient once established).
   */
  routine: WateringPhase | null;
  /**
   * The dormant-season cadence, or `null` when watering should be
   * suspended entirely (`winterFactor === 0`).
   */
  winter: WateringPhase | null;
  /**
   * Set when nothing routine is scheduled, explaining why — so the UI
   * can say "rain does this for you" instead of silently omitting it.
   */
  suppressedReason: string | null;
}

/** `TIMES_PER_WEEK` expressed as a whole-day interval. */
function toDays(watering: WateringSpec): number {
  if (watering.patternType === 'EVERY_N_DAYS' && watering.everyNDays) {
    return watering.everyNDays;
  }
  if (watering.timesPerWeek) {
    // 7 / n, floored to a whole day and never below 1. The contract
    // guarantees 1-7, so this cannot produce a zero step.
    return Math.max(1, Math.floor(7 / watering.timesPerWeek));
  }
  // The contract guarantees one of the two is set; fall back rather than
  // scheduling something nonsensical if a server ever breaks that.
  return 7;
}

/**
 * Build the phases to schedule for a plant.
 *
 * @param outdoors whether this plant lives outside — rainfall only
 *   substitutes for watering out there.
 */
export function buildWateringSchedule(
  watering: WateringSpec,
  outdoors: boolean,
): WateringSchedule {
  const baseDays = toDays(watering);

  const establishment =
    watering.establishmentWeeks && watering.establishmentWeeks > 0
      ? {
          // Establishing plants need water more often than the settled
          // cadence; halving the interval is the conventional rule.
          everyNDays: Math.max(1, Math.floor(baseDays / 2)),
          reason: 'establishment' as const,
          weeks: watering.establishmentWeeks,
        }
      : null;

  // Rain only does the job outdoors, and only once established — the
  // establishment phase above still applies either way.
  const rainfallCovers = outdoors && watering.rainfallSufficientWhenEstablished;

  const routine: WateringPhase | null = rainfallCovers
    ? null
    : { everyNDays: baseDays, reason: 'routine' };

  // winterFactor multiplies the interval: 2 means half as often. 0 means
  // stop, which is a suspended reminder rather than a zero-length step.
  const winter: WateringPhase | null =
    watering.winterFactor === 0 || !routine
      ? null
      : {
          everyNDays: Math.max(1, Math.round(baseDays * watering.winterFactor)),
          reason: 'winter',
        };

  return {
    establishment,
    routine,
    winter,
    suppressedReason: rainfallCovers
      ? 'Rainfall is enough for this plant once it is established.'
      : null,
  };
}

/** True when the plant lives outdoors according to the stored conditions. */
export function isOutdoors(conditions?: LocalConditions | null): boolean {
  return conditions?.setting === 'outdoor';
}

/**
 * Whether watering should stop entirely over winter.
 *
 * Separated out because it is the single most consequential flag: a
 * dormant plant watered on the summer schedule rots.
 */
export function suspendsInWinter(watering: WateringSpec): boolean {
  return watering.winterFactor === 0;
}
