/**
 * Rendering v4's structured care data as the sentences the local plant
 * model stores.
 *
 * v4 removed the prose fields — `headline` and the profile's `summary`
 * are the only free text left, and everything else is enums. The app's
 * `Plant` still keeps `watering` / `light` / `otherCare` strings, and
 * `derivePlantHealth` treats an empty one as "needs attention", so the
 * structured data has to be turned back into a sentence somewhere.
 *
 * Doing it here, once, keeps that conversion out of the screens and
 * makes it the obvious thing to delete when the model itself goes
 * structured.
 */

import type { CandidateSummary, PlantProfile, WateringSpec } from '../api';

const SUN_LABEL: Record<string, string> = {
  full_sun: 'Full sun (6 h+ direct)',
  partial_sun: 'Partial sun (4–6 h direct)',
  partial_shade: 'Partial shade (2–4 h direct)',
  full_shade: 'Full shade (under 2 h direct)',
  bright_indirect: 'Bright indirect light',
  medium_light: 'Medium light',
  low_light: 'Low light',
};

const METHOD_LABEL: Record<WateringSpec['method'], string> = {
  top: 'Water from the top',
  bottom: 'Water from below',
  soak_and_dry: 'Soak thoroughly, then let it dry out',
  keep_evenly_moist: 'Keep the soil evenly moist',
  misting_only: 'Mist only',
};

/** "Every 10 days" / "3 times a week". */
export function describeCadence(watering: WateringSpec): string {
  if (watering.patternType === 'EVERY_N_DAYS' && watering.everyNDays) {
    return watering.everyNDays === 1 ? 'Daily' : `Every ${watering.everyNDays} days`;
  }
  if (watering.timesPerWeek) {
    return watering.timesPerWeek === 1
      ? 'Once a week'
      : `${watering.timesPerWeek} times a week`;
  }
  return 'As needed';
}

/**
 * The watering line, including the two qualifiers that change what a
 * user should actually do: dormancy (`winterFactor: 0` means stop) and
 * rainfall covering an established outdoor plant.
 */
export function describeWatering(watering: WateringSpec): string {
  const parts = [describeCadence(watering), METHOD_LABEL[watering.method]];

  if (watering.checkBeforeWatering) parts.push(watering.checkBeforeWatering);
  if (watering.winterFactor === 0) {
    parts.push('Stop watering entirely while dormant in winter.');
  } else if (watering.winterFactor > 1) {
    parts.push(`Water ${watering.winterFactor}× less often in winter.`);
  }
  if (watering.rainfallSufficientWhenEstablished) {
    parts.push('Once established outdoors, rainfall is usually enough.');
  }
  if (watering.establishmentWeeks) {
    parts.push(
      `Water more often for the first ${watering.establishmentWeeks} weeks while it establishes.`,
    );
  }

  return parts.join('. ').replace(/\.\./g, '.');
}

/** The light line, from whichever of the two sun scales the server filled. */
export function describeLight(sun: CandidateSummary['sun']): string {
  const key = sun.outdoor ?? sun.indoor;
  const label = key ? (SUN_LABEL[key] ?? key.replace(/_/g, ' ')) : 'Light needs unknown';
  return sun.note ? `${label}. ${sun.note}` : label;
}

/**
 * Everything else worth writing down: soil, safety warnings, pruning,
 * container sizing and the problems to watch for.
 */
export function describeOtherCare(profile: PlantProfile): string {
  const parts: string[] = [];

  parts.push(
    `Soil: ${profile.soil.texturesTolerated.join(', ')}; ` +
      `prefers ${profile.soil.phPreferred} pH`,
  );
  if (profile.soil.amendment) parts.push(profile.soil.amendment);

  // Ericaceous plants don't sulk in alkaline soil, they die in it.
  if (
    profile.soil.phTolerated.length === 1 &&
    profile.soil.phTolerated[0] === 'acidic'
  ) {
    parts.push('Needs acidic (ericaceous) soil — it will not survive in lime');
  }

  if (profile.safety.notes) parts.push(profile.safety.notes);

  if (profile.pruning) {
    parts.push(`Prune in ${profile.pruning.seasons.join('/')}: ${profile.pruning.note}`);
  }

  if (profile.container.potSuitable && profile.container.minPot) {
    parts.push(
      `Pot at least ${profile.container.minPot.diameterCm} cm across`,
    );
  }
  if (profile.container.frostProofPotNeeded) {
    parts.push('Use a frost-proof pot outdoors');
  }

  // hardiness null means unknown — say nothing rather than guessing.
  if (profile.hardiness && !profile.hardiness.survivesWinterOutdoors) {
    parts.push('Will not survive winter outdoors here');
  } else if (profile.hardiness?.needsCover) {
    parts.push(
      profile.hardiness.coverMethod
        ? `Protect over winter (${profile.hardiness.coverMethod.replace(/_/g, ' ')})`
        : 'Protect over winter',
    );
  }

  if (profile.commonProblems.length) {
    parts.push(`Watch for: ${profile.commonProblems.join(', ')}`);
  }

  return parts.join('. ');
}

/** The form fields a candidate alone can fill, before its profile lands. */
export function candidateToFormValues(candidate: CandidateSummary): {
  name: string;
  species: string;
  notes: string;
  light: string;
} {
  return {
    name: candidate.identity.commonName,
    species: candidate.identity.botanicalName,
    notes: candidate.headline,
    light: describeLight(candidate.sun),
  };
}

/** The remaining fields, once the profile has been fetched. */
export function profileToFormValues(profile: PlantProfile): {
  watering: string;
  light: string;
  otherCare: string;
  notes: string;
} {
  return {
    watering: describeWatering(profile.watering),
    light: describeLight(profile.sun),
    otherCare: describeOtherCare(profile),
    notes: profile.summary,
  };
}
