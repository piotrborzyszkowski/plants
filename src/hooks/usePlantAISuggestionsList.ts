import { useState, useEffect, useRef, useCallback } from 'react';
import { getPlantSuggestionsListPaginated } from '../services';
import { thinkingIndicator } from '../services/thinkingIndicator';
import { describeSuggestionError } from './aiErrors';
import type { PlantAISuggestion } from '../services';
import type { CaptureData } from '../navigation/types';

const PAGE_SIZE = 3;

interface UsePlantAISuggestionsListResult {
  suggestions: PlantAISuggestion[];
  isLoading: boolean;
  isLoadingMore: boolean;
  hasMore: boolean;
  error: string | null;
  loadMore: () => void;
}

/**
 * Fetches a paginated list of AI plant suggestions.
 * Initially loads the first batch; exposes `loadMore` to fetch subsequent pages.
 *
 * All calls are tracked by the global thinking indicator so a "thinking" state
 * is shown in the UI when responses take longer than the configured delay.
 */
export function usePlantAISuggestionsList(
  captureData: CaptureData | undefined,
): UsePlantAISuggestionsListResult {
  const [suggestions, setSuggestions] = useState<PlantAISuggestion[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cancelledRef = useRef(false);
  const offsetRef = useRef(0);

  // Initial load
  useEffect(() => {
    if (!captureData) return;

    cancelledRef.current = false;
    setIsLoading(true);
    setSuggestions([]);
    setError(null);
    offsetRef.current = 0;

    thinkingIndicator
      .track(getPlantSuggestionsListPaginated(captureData, 0, PAGE_SIZE))
      .then((result) => {
        if (!cancelledRef.current) {
          setSuggestions(result.items);
          setHasMore(result.hasMore);
          offsetRef.current = result.items.length;
        }
      })
      .catch((err) => {
        if (!cancelledRef.current) {
          console.warn('[usePlantAISuggestionsList] Failed to fetch suggestions:', err);
          // Without this the screen falls through to its empty state,
          // which says "no plants found" — a wrong answer rather than a
          // missing one.
          setError(describeSuggestionError(err));
        }
      })
      .finally(() => {
        if (!cancelledRef.current) {
          setIsLoading(false);
        }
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

    thinkingIndicator
      .track(getPlantSuggestionsListPaginated(captureData, offsetRef.current, PAGE_SIZE))
      .then((result) => {
        if (!cancelledRef.current) {
          setSuggestions((prev) => [...prev, ...result.items]);
          setHasMore(result.hasMore);
          offsetRef.current += result.items.length;
        }
      })
      .catch((err) => {
        if (!cancelledRef.current) {
          setError(describeSuggestionError(err, "Couldn't load more plants."));
        }
      })
      .finally(() => {
        if (!cancelledRef.current) {
          setIsLoadingMore(false);
        }
      });
  }, [captureData, isLoadingMore, hasMore]);

  return { suggestions, isLoading, isLoadingMore, hasMore, error, loadMore };
}
