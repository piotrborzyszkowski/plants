/**
 * What the app knows about caring for one plant.
 *
 * Two sources, and the user's own entries win: a fetched profile is the
 * model's opinion, an override is the owner's. Merging happens here so
 * every consumer — the detail screen, the care plan, the reminder
 * generator — reads the same answer, rather than each deciding which
 * source to trust.
 *
 * The merge is per field, not all-or-nothing: someone who corrects the
 * watering cadence keeps the profile's soil, hardiness and pruning.
 */

import type {
  CareCadence,
  CareOverrides,
  LightBand,
  Plant,
  PlantCareSnapshot,
} from '../models';
import type { CandidateSummary, PlantProfile, WateringSpec } from '../api';

/** The cadence a plant should actually be watered on, whatever its source. */
export function effectiveCadence(
  plant: Pick<Plant, 'care' | 'careOverrides'>,
): CareCadence | null {
  if (plant.careOverrides?.watering) return plant.careOverrides.watering;

  const spec = plant.care?.profile.watering;
  if (!spec) return null;
  return cadenceFromSpec(spec);
}

/** A profile's watering block as the app's own cadence shape. */
export function cadenceFromSpec(spec: WateringSpec): CareCadence {
  return spec.patternType === 'EVERY_N_DAYS'
    ? { patternType: 'EVERY_N_DAYS', everyNDays: spec.everyNDays ?? 7 }
    : { patternType: 'TIMES_PER_WEEK', timesPerWeek: spec.timesPerWeek ?? 1 };
}

/** The light band to show, preferring the user's own answer. */
export function effectiveLight(
  plant: Pick<Plant, 'care' | 'careOverrides'>,
): LightBand | null {
  if (plant.careOverrides?.light) return plant.careOverrides.light;

  const sun = plant.care?.profile.sun;
  return (sun?.outdoor ?? sun?.indoor ?? null) as LightBand | null;
}

/**
 * The profile a care plan should be generated from.
 *
 * The contract treats a supplied `watering` block as authoritative, so
 * an overridden cadence has to reach the request — otherwise the user
 * corrects the schedule, regenerates, and gets the model's cadence back.
 */
export function profileWithOverrides(
  snapshot: PlantCareSnapshot,
  overrides?: CareOverrides,
): PlantProfile {
  if (!overrides?.watering) return snapshot.profile;

  const { watering } = overrides;
  return {
    ...snapshot.profile,
    watering: {
      ...snapshot.profile.watering,
      patternType: watering.patternType,
      // Exactly one is set, matching the pattern — the same guarantee
      // the API makes, so downstream code needs no special case.
      everyNDays: watering.patternType === 'EVERY_N_DAYS'
        ? watering.everyNDays ?? null
        : null,
      timesPerWeek: watering.patternType === 'TIMES_PER_WEEK'
        ? watering.timesPerWeek ?? null
        : null,
    },
  };
}

// ── Display ────────────────────────────────────────────────────────

const LIGHT_LABEL: Record<LightBand, string> = {
  full_sun: 'Full sun — 6 h+ direct',
  partial_sun: 'Partial sun — 4–6 h direct',
  partial_shade: 'Partial shade — 2–4 h direct',
  full_shade: 'Full shade — under 2 h direct',
  bright_direct: 'Bright, with direct sun on it',
  bright_indirect: 'Bright indirect light',
  medium_light: 'Medium light',
  low_light: 'Low light',
};

/** Short labels, for the chips on a picker. */
export const LIGHT_SHORT_LABEL: Record<LightBand, string> = {
  full_sun: 'Full sun',
  partial_sun: 'Partial sun',
  partial_shade: 'Partial shade',
  full_shade: 'Full shade',
  bright_direct: 'Direct sun',
  bright_indirect: 'Bright indirect',
  medium_light: 'Medium light',
  low_light: 'Low light',
};

export const OUTDOOR_LIGHT_BANDS: LightBand[] = [
  'full_sun',
  'partial_sun',
  'partial_shade',
  'full_shade',
];

export const INDOOR_LIGHT_BANDS: LightBand[] = [
  'bright_direct',
  'bright_indirect',
  'medium_light',
  'low_light',
];

export function describeLightBand(band: LightBand): string {
  return LIGHT_LABEL[band];
}

/** "Every 10 days" / "3 times a week". */
export function describeCadence(cadence: CareCadence): string {
  if (cadence.patternType === 'EVERY_N_DAYS') {
    const days = cadence.everyNDays ?? 0;
    if (days === 1) return 'Daily';
    return days > 0 ? `Every ${days} days` : 'As needed';
  }
  const times = cadence.timesPerWeek ?? 0;
  if (times === 1) return 'Once a week';
  return times > 0 ? `${times} times a week` : 'As needed';
}

/**
 * The fields a lean candidate can fill on the add-plant form, before
 * its profile lands. Care is not among them — that arrives structured,
 * from the profile, and is stored as such.
 */
export function candidateToFormValues(candidate: CandidateSummary): {
  name: string;
  species: string;
  notes: string;
} {
  return {
    name: candidate.identity.commonName,
    species: candidate.identity.botanicalName,
    notes: candidate.headline,
  };
}
