/**
 * Turning a stored care profile into the sections the plant screen
 * shows.
 *
 * Kept out of the screen because most of this is judgement about what
 * *not* to say. Three rules run through it:
 *
 * - **Unknown is not "no".** `hardiness: null` means the model could not
 *   judge it; rendering that as "not hardy" would be a lie the user acts
 *   on. Absent data produces an absent section.
 * - **Consequences are warnings, not rows.** An ericaceous plant in lime
 *   soil dies; a dormant plant on the summer watering schedule rots.
 *   Those read as warnings or they get skimmed past.
 * - **Say the qualifier, not just the cadence.** "Every 10 days" without
 *   "stop in winter" is worse than useless.
 */

import type { PlantProfile, Season, WateringSpec } from '../api';
import type { CareOverrides, LightBand } from '../models';
import { cadenceFromSpec, describeCadence, describeLightBand } from './plantCare';
import { buildWateringSchedule } from './wateringSchedule';

/** How a line should read — plain fact, or something with a cost. */
export type CareTone = 'normal' | 'warning' | 'highlight';

export interface CareLine {
  /** Short lead-in, when the value needs naming. */
  label?: string;
  text: string;
  tone?: CareTone;
}

export interface CareSection {
  key: string;
  title: string;
  icon: 'water' | 'sun' | 'leaf' | 'alert' | 'info' | 'snow' | 'temperature' | 'bug';
  lines: CareLine[];
}

// ── Labels ─────────────────────────────────────────────────────────

const METHOD_LABEL: Record<WateringSpec['method'], string> = {
  top: 'Water from the top',
  bottom: 'Water from below',
  soak_and_dry: 'Soak thoroughly, then let it dry out',
  keep_evenly_moist: 'Keep the soil evenly moist',
  misting_only: 'Mist only',
};

const AMOUNT_LABEL: Record<string, string> = {
  sparing: 'a little at a time',
  moderate: 'a moderate amount',
  thorough: 'until it drains through',
};

const SUN_LABEL: Record<string, string> = {
  full_sun: 'Full sun — 6 h+ direct',
  partial_sun: 'Partial sun — 4–6 h direct',
  partial_shade: 'Partial shade — 2–4 h direct',
  full_shade: 'Full shade — under 2 h direct',
  bright_indirect: 'Bright indirect light',
  medium_light: 'Medium light',
  low_light: 'Low light',
};

const COVER_LABEL: Record<string, string> = {
  mulch: 'a thick mulch',
  fleece_wrap: 'a fleece wrap',
  move_to_sheltered_spot: 'moving it somewhere sheltered',
};

const SEASON_ORDER: Season[] = ['spring', 'summer', 'autumn', 'winter'];

function titleCase(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1).replace(/_/g, ' ');
}

function joinList(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

// ── Establishment ──────────────────────────────────────────────────

const MS_PER_WEEK = 7 * 24 * 60 * 60 * 1000;

/**
 * Whole weeks left of the denser first-season watering, or `null` when
 * the plant is not in that window — it was never planted, the profile
 * gives no establishment period, or the period has passed.
 */
export function establishmentWeeksLeft(
  watering: WateringSpec,
  plantedAt: string | null | undefined,
  now: Date = new Date(),
): number | null {
  if (!watering.establishmentWeeks || !plantedAt) return null;

  const planted = new Date(plantedAt).getTime();
  if (Number.isNaN(planted)) return null;

  const elapsedWeeks = (now.getTime() - planted) / MS_PER_WEEK;
  const left = watering.establishmentWeeks - elapsedWeeks;
  // Under a week left still counts as "in the window" — rounding it to
  // zero would drop the reminder a week early.
  return left > 0 ? Math.max(1, Math.round(left)) : null;
}

// ── Sections ───────────────────────────────────────────────────────

function wateringSection(
  profile: PlantProfile,
  outdoors: boolean,
  plantedAt: string | null | undefined,
  now: Date,
  overrides: CareOverrides | undefined,
): CareSection {
  const { watering } = profile;
  const schedule = buildWateringSchedule(watering, outdoors);
  const lines: CareLine[] = [];

  // The owner's cadence beats the model's, and says so — otherwise a
  // correction looks like it was ignored.
  const cadence = overrides?.watering ?? cadenceFromSpec(watering);
  lines.push({ text: describeCadence(cadence), tone: 'highlight' });
  if (overrides?.watering) {
    lines.push({ text: 'Your own schedule.' });
  }

  const amount = AMOUNT_LABEL[watering.amount] ?? watering.amount;
  lines.push({ text: `${METHOD_LABEL[watering.method]}, ${amount}.` });

  if (watering.checkBeforeWatering) {
    lines.push({ label: 'Check first', text: watering.checkBeforeWatering });
  }

  // The qualifiers, in order of how much damage getting them wrong does.
  if (watering.winterFactor === 0) {
    lines.push({
      text: 'Stop watering over winter — it is dormant, and wet roots rot.',
      tone: 'warning',
    });
  } else if (watering.winterFactor > 1) {
    lines.push({
      text: `Water ${watering.winterFactor}× less often in winter.`,
    });
  }

  const weeksLeft = establishmentWeeksLeft(watering, plantedAt, now);
  if (weeksLeft !== null) {
    lines.push({
      text:
        `Extra watering while it settles in — about ${weeksLeft} ` +
        `${weeksLeft === 1 ? 'week' : 'weeks'} to go.`,
      tone: 'highlight',
    });
  } else if (watering.establishmentWeeks && !plantedAt) {
    lines.push({
      text: `Water more often for its first ${watering.establishmentWeeks} weeks once planted.`,
    });
  }

  if (schedule.suppressedReason) {
    lines.push({ text: 'Once established, rain does the job out here.' });
  }

  return { key: 'watering', title: 'Watering', icon: 'water', lines };
}

function conditionsSection(
  profile: PlantProfile,
  overrides: CareOverrides | undefined,
): CareSection {
  const lines: CareLine[] = [];

  const sunKey = overrides?.light ?? profile.sun.outdoor ?? profile.sun.indoor;
  lines.push({
    label: 'Light',
    text: sunKey
      ? (SUN_LABEL[sunKey] ?? describeLightBand(sunKey as LightBand))
      : 'Not known',
  });
  if (profile.sun.note) lines.push({ text: profile.sun.note });

  lines.push({
    label: 'Temperature',
    text:
      `Happy between ${profile.temperature.idealMinC}° and ` +
      `${profile.temperature.idealMaxC}°C; survives down to ` +
      `${profile.temperature.survivalMinC}°C.`,
  });

  lines.push({
    label: 'Humidity',
    text: profile.humidity.boost
      ? `${titleCase(profile.humidity.preferred)}. ${profile.humidity.boost}`
      : titleCase(profile.humidity.preferred) +
        (profile.humidity.toleratesDryAir ? '. Copes with dry air.' : '.'),
  });

  return { key: 'conditions', title: 'Light & climate', icon: 'sun', lines };
}

function soilSection(profile: PlantProfile): CareSection {
  const { soil } = profile;
  const lines: CareLine[] = [];

  // Ericaceous plants die of lime-induced chlorosis. That is a warning,
  // not a preference, and it belongs above the ordinary soil detail.
  if (soil.phTolerated.length === 1 && soil.phTolerated[0] === 'acidic') {
    lines.push({
      text: 'Needs acidic (ericaceous) soil — it will not survive in lime.',
      tone: 'warning',
    });
  }

  lines.push({
    label: 'Soil',
    text:
      `${joinList(soil.texturesTolerated.map(titleCase))}; prefers ` +
      `${soil.phPreferred} pH and ${soil.moisturePreferred} ground.`,
  });

  if (soil.amendment) lines.push({ text: soil.amendment });

  if (profile.container.potSuitable && profile.container.minPot) {
    const pot = profile.container.minPot;
    lines.push({
      label: 'In a pot',
      text:
        `At least ${pot.diameterCm} cm across and ${pot.depthCm} cm deep` +
        (profile.container.repotEveryYears
          ? `; repot every ${profile.container.repotEveryYears} years.`
          : '.'),
    });
  } else if (!profile.container.potSuitable) {
    lines.push({ text: 'Not suited to growing in a pot.' });
  }

  if (profile.container.frostProofPotNeeded) {
    lines.push({
      text: 'Use a frost-proof pot — an ordinary one cracks over winter.',
      tone: 'warning',
    });
  }

  return { key: 'soil', title: 'Soil & pot', icon: 'leaf', lines };
}

function safetySection(profile: PlantProfile): CareSection | null {
  const { safety } = profile;
  const toxicTo: string[] = [];
  if (safety.toxicToCats) toxicTo.push('cats');
  if (safety.toxicToDogs) toxicTo.push('dogs');
  if (safety.toxicToHumans) toxicTo.push('people');

  if (!toxicTo.length && !safety.thorny) return null;

  const lines: CareLine[] = [];
  if (toxicTo.length) {
    lines.push({ text: `Toxic to ${joinList(toxicTo)}.`, tone: 'warning' });
  }
  if (safety.thorny) lines.push({ text: 'Thorny — site it away from paths.', tone: 'warning' });
  // The contract guarantees notes are present exactly when a flag is set.
  if (safety.notes) lines.push({ text: safety.notes });

  return { key: 'safety', title: 'Safety', icon: 'alert', lines };
}

function hardinessSection(profile: PlantProfile): CareSection | null {
  const { hardiness } = profile;
  // null means the model could not judge it — say nothing at all rather
  // than implying the plant is tender.
  if (!hardiness) return null;

  const lines: CareLine[] = [];

  if (!hardiness.survivesWinterOutdoors) {
    lines.push({ text: 'Will not survive winter outdoors here.', tone: 'warning' });
    if (hardiness.canOverwinterIndoors && hardiness.overwintering) {
      const over = hardiness.overwintering;
      lines.push({
        label: 'Overwinter indoors',
        text:
          `Keep it between ${over.minTempC}° and ${over.maxTempC}°C, ` +
          `${over.light === 'dark_ok' ? 'light not needed' : 'somewhere bright'}. ` +
          over.notes,
      });
    } else if (hardiness.canOverwinterIndoors === false) {
      lines.push({ text: 'Treat it as an annual — it cannot be overwintered.' });
    }
    return { key: 'hardiness', title: 'Winter', icon: 'snow', lines };
  }

  lines.push({
    text: hardiness.hardyToZone
      ? `Hardy down to zone ${hardiness.hardyToZone}.`
      : 'Survives winter outdoors here.',
  });
  if (hardiness.borderline) {
    lines.push({
      text: 'Close to its limit here — worth protecting to be safe.',
      tone: 'warning',
    });
  }
  if (hardiness.needsCover) {
    lines.push({
      text: hardiness.coverMethod
        ? `Cover it over winter with ${COVER_LABEL[hardiness.coverMethod] ?? hardiness.coverMethod.replace(/_/g, ' ')}.`
        : 'Cover it over winter.',
    });
  }

  return { key: 'hardiness', title: 'Winter', icon: 'snow', lines };
}

/**
 * One row per season, saying what happens in it. Purely for orientation
 * — "when do I do things to this plant" at a glance.
 */
export interface SeasonMarkers {
  season: Season;
  events: string[];
}

export function buildSeasonStrip(profile: PlantProfile): SeasonMarkers[] {
  const byseason = new Map<Season, string[]>(
    SEASON_ORDER.map((season) => [season, []]),
  );
  const add = (season: Season, event: string) => byseason.get(season)?.push(event);

  profile.plantingSeasons.forEach((s) => add(s, 'Plant'));
  profile.flowering?.seasons.forEach((s) => add(s, 'Flowers'));
  profile.pruning?.seasons.forEach((s) => add(s, 'Prune'));
  profile.edible?.harvestSeasons.forEach((s) => add(s, 'Harvest'));

  return SEASON_ORDER.map((season) => ({
    season,
    events: byseason.get(season) ?? [],
  }));
}

function jobsSection(profile: PlantProfile): CareSection | null {
  const lines: CareLine[] = [];

  if (profile.pruning) {
    lines.push({
      label: `Prune in ${joinList(profile.pruning.seasons)}`,
      text: profile.pruning.note,
    });
  }
  if (profile.flowering?.seasons.length) {
    lines.push({
      label: 'Flowers',
      text:
        `${joinList(profile.flowering.seasons)}` +
        (profile.flowering.colors.length
          ? `, ${joinList(profile.flowering.colors)}`
          : '') +
        (profile.flowering.fragrant ? ', scented.' : '.'),
    });
  }
  if (profile.edible) {
    lines.push({
      label: 'Edible',
      text:
        `${joinList(profile.edible.parts)}` +
        (profile.edible.harvestSeasons.length
          ? `, harvested in ${joinList(profile.edible.harvestSeasons)}.`
          : '.'),
    });
  }

  return lines.length ? { key: 'jobs', title: 'Through the year', icon: 'info', lines } : null;
}

function problemsSection(profile: PlantProfile): CareSection | null {
  if (!profile.commonProblems.length) return null;
  return {
    key: 'problems',
    title: 'Watch for',
    icon: 'bug',
    lines: profile.commonProblems.map((text) => ({ text })),
  };
}

/** The user's own free-text note, when they left one. */
function noteSection(overrides: CareOverrides | undefined): CareSection | null {
  const note = overrides?.note?.trim();
  return note ? { key: 'note', title: 'Your notes', icon: 'info', lines: [{ text: note }] } : null;
}

export interface CareSectionOptions {
  /** Rainfall only substitutes for watering outdoors. */
  outdoors: boolean;
  /** Drives the establishment countdown. */
  plantedAt?: string | null;
  /** The owner's own answers, which win over the profile's. */
  overrides?: CareOverrides;
  /** Injectable clock, for tests. */
  now?: Date;
}

/**
 * The sections to render for a stored profile, in the order they are
 * most often needed. Sections with nothing to say are absent, never
 * empty.
 */
export function buildCareSections(
  profile: PlantProfile,
  options: CareSectionOptions,
): CareSection[] {
  const now = options.now ?? new Date();
  return [
    wateringSection(profile, options.outdoors, options.plantedAt, now, options.overrides),
    conditionsSection(profile, options.overrides),
    soilSection(profile),
    safetySection(profile),
    hardinessSection(profile),
    jobsSection(profile),
    problemsSection(profile),
    noteSection(options.overrides),
  ].filter((section): section is CareSection => section !== null);
}
