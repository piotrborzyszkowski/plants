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
