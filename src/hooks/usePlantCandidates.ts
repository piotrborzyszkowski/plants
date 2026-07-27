/**
 * Paginated AI candidates for a capture.
 *
 * Replaces the v3 suggestion hooks. Three states now, not two:
 *
 * - **candidates** — the list to render;
 * - **outcome / guidance** — a *successful* empty result. `uncertain`,
 *   `no_plant_detected` and `no_matches` all arrive as HTTP 200 with an
 *   explanation of what would help. Rendering these as errors is the
 *   mistake the contract explicitly warns about;
 * - **error** — an actual transport or API failure.
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import { getCandidatesPaginated, isEmptyOutcome } from '../services/aiSuggestions';
import { thinkingIndicator } from '../services/thinkingIndicator';
import { describeSuggestionError } from './aiErrors';
import type { CandidateResult } from '../services/aiSuggestions';
import type { CandidateSummary, LocalConditions, SuggestConstraints } from '../api';
import type { CaptureData } from '../navigation/types';

const PAGE_SIZE = 3;

export interface UsePlantCandidatesResult {
  candidates: CandidateSummary[];
  isLoading: boolean;
  isLoadingMore: boolean;
  hasMore: boolean;
  /** Transport/API failure. Never set for an empty-but-successful outcome. */
  error: string | null;
  /** `null` until the first response lands. */
  outcome: CandidateResult['outcome'] | null;
  /** What would help, when the outcome is an empty one. */
  guidance: string | null;
  /** True when the call succeeded but produced nothing to show. */
  isEmptyResult: boolean;
  loadMore: () => void;
}

export function usePlantCandidates(
  captureData: CaptureData | undefined,
  conditions?: LocalConditions | null,
  constraints?: SuggestConstraints,
): UsePlantCandidatesResult {
  const [candidates, setCandidates] = useState<CandidateSummary[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<CandidateResult['outcome'] | null>(null);
  const [guidance, setGuidance] = useState<string | null>(null);
  const cancelledRef = useRef(false);
  const offsetRef = useRef(0);

  // Held in a ref so a fresh object identity on re-render doesn't
  // re-trigger the fetch; the capture is what identifies the request.
  const contextRef = useRef({ conditions, constraints });
  contextRef.current = { conditions, constraints };

  useEffect(() => {
    if (!captureData) return;

    cancelledRef.current = false;
    setIsLoading(true);
    setCandidates([]);
    setError(null);
    setOutcome(null);
    setGuidance(null);
    offsetRef.current = 0;

    const { conditions: c, constraints: k } = contextRef.current;

    thinkingIndicator
      .track(getCandidatesPaginated(captureData, 0, PAGE_SIZE, c ?? undefined, k))
      .then((result) => {
        if (cancelledRef.current) return;
        setCandidates(result.candidates);
        setHasMore(result.hasMore);
        setOutcome(result.outcome);
        setGuidance(result.guidance);
        offsetRef.current = result.candidates.length;
      })
      .catch((err) => {
        if (cancelledRef.current) return;
        console.warn('[usePlantCandidates] Failed to fetch candidates:', err);
        setError(describeSuggestionError(err));
      })
      .finally(() => {
        if (!cancelledRef.current) setIsLoading(false);
      });

    return () => {
      cancelledRef.current = true;
      thinkingIndicator.cancelAll();
    };
  }, [captureData]);

  const loadMore = useCallback(() => {
    if (!captureData || isLoadingMore || !hasMore) return;

    setIsLoadingMore(true);
    setError(null);
    const { conditions: c, constraints: k } = contextRef.current;

    thinkingIndicator
      .track(
        getCandidatesPaginated(
          captureData,
          offsetRef.current,
          PAGE_SIZE,
          c ?? undefined,
          k,
        ),
      )
      .then((result) => {
        if (cancelledRef.current) return;
        setCandidates((prev) => [...prev, ...result.candidates]);
        setHasMore(result.hasMore);
        offsetRef.current += result.candidates.length;
      })
      .catch((err) => {
        if (!cancelledRef.current) {
          setError(describeSuggestionError(err, "Couldn't load more plants."));
        }
      })
      .finally(() => {
        if (!cancelledRef.current) setIsLoadingMore(false);
      });
  }, [captureData, isLoadingMore, hasMore]);

  return {
    candidates,
    isLoading,
    isLoadingMore,
    hasMore,
    error,
    outcome,
    guidance,
    isEmptyResult: outcome !== null && isEmptyOutcome(outcome),
    loadMore,
  };
}
