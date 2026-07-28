/**
 * Phase two: the full care profile for one chosen candidate.
 *
 * Deliberately triggered by a `candidate` argument rather than fired for
 * every card — all four AI endpoints share one daily quota, and a
 * profile per card would spend it on data nobody reads.
 */

import { useState, useEffect, useRef } from 'react';
import { fetchPlantProfile } from '../services/plantProfile';
import { thinkingIndicator } from '../services/thinkingIndicator';
import { describeSuggestionError } from './aiErrors';
import type {
  CandidateSummary,
  LocalConditions,
  PlantProfile,
  SuggestPlacement,
} from '../api';

export interface UsePlantProfileResult {
  profile: PlantProfile | null;
  isLoading: boolean;
  error: string | null;
  /** True when served from the device cache, so no quota was spent. */
  fromCache: boolean;
}

/**
 * @param candidate the card the user picked, or `undefined` to skip the
 *   fetch entirely.
 */
export function usePlantProfile(
  candidate: Pick<CandidateSummary, 'identity'> | undefined,
  conditions?: LocalConditions | null,
  /** The spot this plant is destined for, when one is known. */
  placement?: SuggestPlacement,
): UsePlantProfileResult {
  const [profile, setProfile] = useState<PlantProfile | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const cancelledRef = useRef(false);

  const conditionsRef = useRef(conditions);
  conditionsRef.current = conditions;
  const placementRef = useRef(placement);
  placementRef.current = placement;

  // Keyed on the botanical name: that, plus the conditions, is what the
  // profile actually depends on.
  const botanicalName = candidate?.identity.botanicalName;

  useEffect(() => {
    if (!candidate || !botanicalName) return;

    cancelledRef.current = false;
    setIsLoading(true);
    setError(null);

    thinkingIndicator
      .track(
        fetchPlantProfile(
          candidate,
          conditionsRef.current ?? undefined,
          placementRef.current,
        ),
      )
      .then((result) => {
        if (cancelledRef.current) return;
        setProfile(result.profile);
        setFromCache(result.fromCache);
      })
      .catch((err) => {
        if (cancelledRef.current) return;
        console.warn('[usePlantProfile] Failed to fetch profile:', err);
        setError(describeSuggestionError(err, "Couldn't load care details."));
      })
      .finally(() => {
        if (!cancelledRef.current) setIsLoading(false);
      });

    return () => {
      cancelledRef.current = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [botanicalName]);

  return { profile, isLoading, error, fromCache };
}
