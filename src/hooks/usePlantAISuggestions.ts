import { useState, useEffect, useRef } from 'react';
import { getPlantSuggestions } from '../services';
import { thinkingIndicator } from '../services/thinkingIndicator';
import { describeSuggestionError } from './aiErrors';
import type { PlantAISuggestion } from '../services';
import type { CaptureData } from '../navigation/types';

interface UsePlantAISuggestionsResult {
  /** AI-suggested field values, or `null` while loading / if no captureData. */
  suggestions: PlantAISuggestion | null;
  /** `true` while the AI call is in flight. */
  isLoading: boolean;
  /**
   * User-facing reason the call failed, or `null`. Without this the form
   * simply never fills in and the user is told nothing.
   */
  error: string | null;
}

/**
 * Fetches AI plant suggestions when `captureData` is provided.
 *
 * The hook triggers a single fetch on mount (or when `captureData` changes).
 * It handles cleanup if the component unmounts before the result arrives.
 *
 * The call is tracked by the global thinking indicator — a "thinking" state
 * will be shown in the UI if the response takes longer than the configured delay.
 */
export function usePlantAISuggestions(
  captureData: CaptureData | undefined,
): UsePlantAISuggestionsResult {
  const [suggestions, setSuggestions] = useState<PlantAISuggestion | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cancelledRef = useRef(false);

  useEffect(() => {
    if (!captureData) return;

    cancelledRef.current = false;
    setIsLoading(true);
    setError(null);

    thinkingIndicator
      .track(getPlantSuggestions(captureData))
      .then((result) => {
        if (!cancelledRef.current) {
          setSuggestions(result);
        }
      })
      .catch((err) => {
        console.warn('[usePlantAISuggestions] Failed to fetch suggestions:', err);
        if (!cancelledRef.current) {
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

  return { suggestions, isLoading, error };
}
