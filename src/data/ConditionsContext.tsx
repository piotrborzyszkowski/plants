/**
 * ConditionsContext — the user's growing conditions.
 *
 * One value describing where their plants live, collected once and sent
 * with every AI call. It is the difference between the model guessing
 * and the model knowing: without it `hardiness` is always `null` and the
 * outdoor-only blocks come back empty (AI contract §5.1).
 *
 * Kept local-only and on-device, like the rest of the app's data.
 */
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import * as ConditionsRepo from '../storage/conditionsRepository';
import type { LocalConditions } from '../api';

export interface ConditionsContextValue {
  /** The stored conditions, or `null` when never set. */
  conditions: LocalConditions | null;
  /** True while reading from storage on launch. */
  isLoading: boolean;
  /** True once the user has answered — drives the onboarding prompt. */
  hasConditions: boolean;
  /** Save (and validate) the conditions. Throws on a mismatched branch. */
  setConditions: (conditions: LocalConditions) => Promise<void>;
  /** Forget them, so the prompt returns. */
  clearConditions: () => Promise<void>;
}

const ConditionsContext = createContext<ConditionsContextValue | null>(null);

export const ConditionsProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [conditions, setConditionsState] = useState<LocalConditions | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    ConditionsRepo.getStoredConditions()
      .then((stored) => {
        if (!cancelled) setConditionsState(stored);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const setConditions = useCallback(async (next: LocalConditions) => {
    // Persist first: reporting conditions the app failed to store would
    // silently revert on the next launch.
    await ConditionsRepo.saveConditions(next);
    setConditionsState(next);
  }, []);

  const clearConditions = useCallback(async () => {
    await ConditionsRepo.clearConditions();
    setConditionsState(null);
  }, []);

  const value = useMemo<ConditionsContextValue>(
    () => ({
      conditions,
      isLoading,
      hasConditions: conditions !== null,
      setConditions,
      clearConditions,
    }),
    [conditions, isLoading, setConditions, clearConditions],
  );

  return (
    <ConditionsContext.Provider value={value}>{children}</ConditionsContext.Provider>
  );
};

export function useConditions(): ConditionsContextValue {
  const ctx = useContext(ConditionsContext);
  if (!ctx) {
    throw new Error('useConditions must be used within a <ConditionsProvider>');
  }
  return ctx;
}
