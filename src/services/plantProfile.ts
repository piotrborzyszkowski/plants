/**
 * Full care profile for one plant — phase two of the AI flow.
 *
 * Fetched when the user commits to a candidate, never per card: it is
 * the expensive half of the contract and all four AI endpoints share one
 * daily quota.
 *
 * **Cache-first.** A profile depends only on *(plant, setting, climate
 * zone)*, so a hit is correct rather than merely a saving — and the
 * backend has no cache of its own yet.
 */

import { environment } from '../config';
import { getPlantProfile, plantProfileCacheKey } from '../api';
import type {
  CandidateSummary,
  LocalConditions,
  PlantProfile,
  SuggestPlacement,
} from '../api';
import type { PlantCareSnapshot } from '../models';
import { getCachedProfile, putCachedProfile } from '../storage/profileCache';

/** Where a profile came from — useful for showing "cached" vs a spinner. */
export interface ProfileResult {
  profile: PlantProfile;
  fromCache: boolean;
}

/**
 * Look up a profile, preferring the on-device cache.
 *
 * @param candidate the card the user picked — `identity.botanicalName`
 *   is passed through, because a common name alone can resolve to a
 *   different plant than the one they chose.
 */
export async function fetchPlantProfile(
  candidate: Pick<CandidateSummary, 'identity'>,
  conditions?: LocalConditions,
  placement?: SuggestPlacement,
): Promise<ProfileResult> {
  const { botanicalName, commonName, cultivar } = candidate.identity;

  if (!environment.features.aiAnalysis) {
    return { profile: dummyProfile(candidate), fromCache: false };
  }

  // The placement is part of the key: a profile answered for a
  // south-facing bed is not the answer for a shaded one.
  const key = plantProfileCacheKey(botanicalName, conditions, placement);
  const cached = await getCachedProfile(key);
  if (cached) return { profile: cached, fromCache: true };

  const response = await getPlantProfile({
    botanicalName,
    commonName,
    cultivar: cultivar ?? undefined,
    conditions,
    ...(placement ? { placement } : {}),
  });

  // Best-effort: a cache write failing must not fail the fetch.
  await putCachedProfile(key, response.profile).catch(() => undefined);

  return { profile: response.profile, fromCache: false };
}

/**
 * Wrap a profile as the snapshot stored on a plant.
 *
 * The conditions key is recorded alongside so a later change of climate
 * zone or setting can be spotted: the advice was true *for that place*,
 * and saying so is the difference between stale data and wrong data.
 */
export function buildCareSnapshot(
  profile: PlantProfile,
  conditions?: LocalConditions | null,
  placement?: SuggestPlacement,
): PlantCareSnapshot {
  return {
    schemaVersion: 4,
    profile,
    fetchedAt: new Date().toISOString(),
    conditionsKey: plantProfileCacheKey(
      profile.identity.botanicalName,
      conditions ?? undefined,
      placement,
    ),
  };
}

/**
 * Whether a snapshot was taken under conditions the user no longer has.
 *
 * A cache hit from a *different* place is exactly what this catches —
 * the profile is still internally consistent, it just describes
 * somewhere else.
 */
export function isSnapshotStale(
  snapshot: PlantCareSnapshot,
  conditions?: LocalConditions | null,
  placement?: SuggestPlacement,
): boolean {
  const current = plantProfileCacheKey(
    snapshot.profile.identity.botanicalName,
    conditions ?? undefined,
    placement,
  );
  return current !== snapshot.conditionsKey;
}

// ── Dummy profile (Alpha1) ─────────────────────────────────────────

/**
 * Built from the candidate so local-only builds show something coherent,
 * and shaped to exercise the parts that are easy to get wrong: a
 * `winterFactor` that suspends watering, an establishment period, and
 * optional blocks that are genuinely null.
 */
function dummyProfile(candidate: Pick<CandidateSummary, 'identity'>): PlantProfile {
  return {
    identity: candidate.identity,
    summary:
      'A forgiving plant for a bright spot. The usual mistake is watering ' +
      'on a fixed schedule rather than checking the soil first.',
    difficulty: 'Easy',
    plantType: 'shrub',
    lifecycle: 'perennial',
    foliageRetention: 'evergreen',
    growthRate: 'moderate',
    spreadHabit: 'clumping',
    size: {
      matureHeightCm: { min: 40, max: 60 },
      matureSpreadCm: { min: 40, max: 60 },
      spreadIndefinite: false,
      yearsToMature: 3,
      supportRequired: false,
      plantingSpacingCm: 45,
    },
    sun: {
      outdoor: 'full_sun',
      indoor: null,
      minDirectHours: 6,
      maxDirectHours: null,
      toleratesMiddaySun: true,
      note: null,
    },
    soil: {
      texturesTolerated: ['loam', 'sandy'],
      drainageTolerated: ['free_draining'],
      phTolerated: ['neutral', 'alkaline'],
      phPreferred: 'neutral',
      moisturePreferred: 'average',
      waterloggingTolerance: 'none',
      phRange: { min: 6.5, max: 7.5 },
      pottingMix: 'standard',
      amendment: 'Mix in 30% grit for drainage.',
    },
    watering: {
      need: 'low',
      patternType: 'EVERY_N_DAYS',
      everyNDays: 10,
      timesPerWeek: null,
      // 0 = suspend entirely while dormant, not "every 0 days".
      winterFactor: 0,
      amount: 'thorough',
      method: 'soak_and_dry',
      checkBeforeWatering: 'Let the top 2–3 cm dry out first.',
      establishmentWeeks: 12,
      rainfallSufficientWhenEstablished: true,
    },
    humidity: { preferred: 'average', toleratesDryAir: true, boost: null },
    temperature: { idealMinC: 10, idealMaxC: 30, survivalMinC: -15 },
    safety: {
      toxicToCats: false,
      toxicToDogs: false,
      toxicToHumans: false,
      thorny: false,
      notes: null,
    },
    exposure: { windTolerance: 'moderate', saltTolerance: 'moderate' },
    container: {
      potSuitable: true,
      minPot: { diameterCm: 30, depthCm: 30, volumeL: 15 },
      frostProofPotNeeded: true,
      repotEveryYears: 3,
      notes: null,
    },
    hardiness: {
      survivesWinterOutdoors: true,
      hardyToZone: '5a',
      borderline: false,
      needsCover: false,
      coverMethod: null,
      canOverwinterIndoors: null,
      overwintering: null,
    },
    flowering: { seasons: ['summer'], colors: ['purple'], fragrant: true },
    pruning: { seasons: ['spring'], note: 'Cut back after flowering, not into old wood.' },
    plantingSeasons: ['spring', 'autumn'],
    edible: null,
    wildlifeValue: ['pollinators', 'butterflies'],
    companionNotes: null,
    commonProblems: ['Root rot in wet winter soil', 'Legginess without pruning'],
  };
}
