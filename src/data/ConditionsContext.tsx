/**
 * ConditionsContext — the user's growing conditions.
 *
 * Where their plants live, collected once and sent with every AI call.
 * It is the difference between the model guessing and the model
 * knowing: without it `hardiness` is always `null` and the outdoor-only
 * blocks come back empty (AI contract §5.1).
 *
 * **One value on the surface, a list underneath.** `conditions` is the
 * active location's, which is all the interface offers today. The
 * locations themselves are here too, so a switcher — or an allotment
 * whose beds carry their own climate — is a UI change rather than a
 * data migration.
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
import * as LocationRepo from '../storage/locationRepository';
import { saveConditionsForLocation } from '../services/locations';
import type { Location } from '../models';
import type { LocalConditions } from '../api';

export interface ConditionsContextValue {
  /** The active location's conditions, or `null` when never set. */
  conditions: LocalConditions | null;
  /** Every known location. One today; the model allows more. */
  locations: Location[];
  /** The location `conditions` came from, when there is one. */
  activeLocation: Location | null;
  /** True while reading from storage on launch. */
  isLoading: boolean;
  /** True once the user has answered — drives the onboarding prompt. */
  hasConditions: boolean;
  /** Save (and validate) the active location's conditions. */
  setConditions: (conditions: LocalConditions) => Promise<void>;
  /** Work in a different location. No UI reaches this yet. */
  setActiveLocation: (locationId: string) => Promise<void>;
  /** Forget them all, so the prompt returns. */
  clearConditions: () => Promise<void>;
}

const ConditionsContext = createContext<ConditionsContextValue | null>(null);

export const ConditionsProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [locations, setLocations] = useState<Location[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const load = useCallback(async () => {
    const [all, active] = await Promise.all([
      LocationRepo.getAllLocations(),
      LocationRepo.getActiveLocationId(),
    ]);
    setLocations(all);
    setActiveId(active);
  }, []);

  useEffect(() => {
    let cancelled = false;

    load()
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [load]);

  // The chosen location, or the first — the same rule the storage layer
  // applies, so a caller reading either gets the same answer.
  const activeLocation = useMemo(
    () => locations.find((l) => l.id === activeId) ?? locations[0] ?? null,
    [locations, activeId],
  );

  const setConditions = useCallback(
    async (next: LocalConditions) => {
      // Persist first: reporting conditions the app failed to store
      // would silently revert on the next launch.
      await saveConditionsForLocation(next, activeLocation?.id);
      await load();
    },
    [activeLocation?.id, load],
  );

  const setActiveLocation = useCallback(
    async (locationId: string) => {
      await LocationRepo.setActiveLocationId(locationId);
      setActiveId(locationId);
    },
    [],
  );

  const clearConditions = useCallback(async () => {
    await LocationRepo.clearLocations();
    setLocations([]);
    setActiveId(null);
  }, []);

  const value = useMemo<ConditionsContextValue>(
    () => ({
      conditions: activeLocation?.conditions ?? null,
      locations,
      activeLocation,
      isLoading,
      hasConditions: !!activeLocation,
      setConditions,
      setActiveLocation,
      clearConditions,
    }),
    [
      activeLocation,
      locations,
      isLoading,
      setConditions,
      setActiveLocation,
      clearConditions,
    ],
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
