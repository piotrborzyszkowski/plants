import { useState, useEffect, useRef } from 'react';
import { getPlantSuggestionsList } from '../services';
import type { PlantAISuggestion } from '../services';
import type { CaptureData } from '../navigation/types';

interface UsePlantAISuggestionsListResult {
  suggestions: PlantAISuggestion[];
  isLoading: boolean;
}

/**
 * Fetches a ranked list of AI plant suggestions when `captureData` is provided.
 */
export function usePlantAISuggestionsList(
  captureData: CaptureData | undefined,
): UsePlantAISuggestionsListResult {
  const [suggestions, setSuggestions] = useState<PlantAISuggestion[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const cancelledRef = useRef(false);

  useEffect(() => {
    if (!captureData) return;

    cancelledRef.current = false;
    setIsLoading(true);

    getPlantSuggestionsList(captureData)
      .then((result) => {
        if (!cancelledRef.current) {
          setSuggestions(result);
        }
      })
      .catch((err) => {
        console.warn('[usePlantAISuggestionsList] Failed to fetch suggestions:', err);
      })
      .finally(() => {
        if (!cancelledRef.current) {
          setIsLoading(false);
        }
      });

    return () => {
      cancelledRef.current = true;
    };
  }, [captureData]);

  return { suggestions, isLoading };
}
