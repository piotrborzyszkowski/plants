/**
 * ConditionsContext — the user's growing conditions.
 *
 * Where their plants live, collected once and sent with every AI call.
 * It is the difference between the model guessing and the model
 * knowing: without it `hardiness` is always `null` and the outdoor-only
 * blocks come back empty (AI contract §5.1).
 *
 * **Keyed by kind.** The app knows a garden and a home; either, both or
 * neither may be set up. Screens ask for the one they mean rather than
 * for "the" conditions, which is what stops an indoor area being
 * answered against the garden's climate zone.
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
import { resolveLocation, saveConditionsForKind } from '../services/locations';
import { onRemoteApplied } from '../sync/syncEngine';
import type { AreaRef, LocationNotes } from '../services/locations';
import type { Location, LocationKind } from '../models';
import type { LocalConditions } from '../api';

export interface ConditionsContextValue {
  /** Every location the user has set up. At most one per kind. */
  locations: Location[];
  /** True while reading from storage on launch. */
  isLoading: boolean;
  /** True once *any* place is described — drives the onboarding prompt. */
  hasConditions: boolean;
  /** The garden, or the home, when it has been set up. */
  locationFor: (kind: LocationKind) => Location | null;
  /**
   * The conditions to send for an area: its own location, or the one
   * whose kind matches its setting. This is what screens with an area
   * in hand should use — never the unqualified value below.
   */
  conditionsForArea: (area?: AreaRef | null) => LocalConditions | null;
  /** Save one place's conditions, creating it the first time. */
  setConditionsFor: (
    kind: LocationKind,
    conditions: LocalConditions,
    notes?: LocationNotes,
  ) => Promise<void>;
  /**
   * The conditions for an unqualified question — no area in hand.
   *
   * Anything that knows which area it is asking about should use
   * `conditionsForArea` instead, which resolves by the area's setting.
   */
  defaultConditions: LocalConditions | null;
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

  // `load()` never toggles `isLoading` past the initial mount above, so
  // re-running it here for a pulled `location` change is already the
  // silent refresh a background sync needs — no spinner flash.
  useEffect(
    () =>
      onRemoteApplied((types) => {
        if (types.includes('location')) void load();
      }),
    [load],
  );

  const locationFor = useCallback(
    (kind: LocationKind) => locations.find((l) => l.kind === kind) ?? null,
    [locations],
  );

  const conditionsForArea = useCallback(
    (area?: AreaRef | null) => resolveLocation(locations, area)?.conditions ?? null,
    [locations],
  );

  // The same rule the storage layer applies, so a caller reading either
  // gets the same answer.
  const fallback = useMemo(
    () => locations.find((l) => l.id === activeId) ?? locations[0] ?? null,
    [locations, activeId],
  );

  const setConditionsFor = useCallback(
    async (kind: LocationKind, next: LocalConditions, notes?: LocationNotes) => {
      // Persist first: reporting conditions the app failed to store
      // would silently revert on the next launch.
      await saveConditionsForKind(kind, next, notes);
      await load();
    },
    [load],
  );

  const clearConditions = useCallback(async () => {
    await LocationRepo.clearLocations();
    setLocations([]);
    setActiveId(null);
  }, []);

  const value = useMemo<ConditionsContextValue>(
    () => ({
      locations,
      isLoading,
      hasConditions: locations.length > 0,
      locationFor,
      conditionsForArea,
      setConditionsFor,
      defaultConditions: fallback?.conditions ?? null,
      clearConditions,
    }),
    [
      locations,
      isLoading,
      locationFor,
      conditionsForArea,
      setConditionsFor,
      fallback,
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
