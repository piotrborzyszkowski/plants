/**
 * Convenience hooks for consuming Area and Plant data from screens.
 *
 * Each hook is a thin selector over useData(), with memoisation to avoid
 * unnecessary re-renders.
 */
import { useMemo } from 'react';
import { useData } from './DataContext';
import type { Area, Plant } from '../models';
import { PlantStatus } from '../models';

// ──────────────────────── Areas ──────────────────────────────────

/** All areas, sorted by name. */
export function useAreas(): {
  areas: Area[];
  loading: boolean;
} {
  const { areas, loading } = useData();
  const sorted = useMemo(
    () => [...areas].sort((a, b) => a.name.localeCompare(b.name)),
    [areas],
  );
  return { areas: sorted, loading };
}

/** Single area by id. Returns `null` if not found (or still loading). */
export function useArea(id: string | undefined): {
  area: Area | null;
  loading: boolean;
} {
  const { areas, loading } = useData();
  const area = useMemo(
    () => (id ? areas.find((a) => a.id === id) ?? null : null),
    [areas, id],
  );
  return { area, loading };
}

// ──────────────────────── Plants ─────────────────────────────────

export interface UsePlantsFilters {
  areaId?: string | null;
  status?: PlantStatus;
}

/** All plants, optionally filtered by area and/or status. Sorted by name. */
export function usePlants(filters?: UsePlantsFilters): {
  plants: Plant[];
  loading: boolean;
} {
  const { plants, loading } = useData();

  const filtered = useMemo(() => {
    let result = plants;

    if (filters?.areaId !== undefined) {
      result = result.filter((p) => p.areaId === filters.areaId);
    }
    if (filters?.status !== undefined) {
      result = result.filter((p) => p.status === filters.status);
    }

    return [...result].sort((a, b) => a.name.localeCompare(b.name));
  }, [plants, filters?.areaId, filters?.status]);

  return { plants: filtered, loading };
}

/** Single plant by id. Returns `null` if not found (or still loading). */
export function usePlant(id: string | undefined): {
  plant: Plant | null;
  loading: boolean;
} {
  const { plants, loading } = useData();
  const plant = useMemo(
    () => (id ? plants.find((p) => p.id === id) ?? null : null),
    [plants, id],
  );
  return { plant, loading };
}

/** Plants belonging to a specific area. Convenience alias for usePlants({ areaId }). */
export function usePlantsByArea(areaId: string): {
  plants: Plant[];
  loading: boolean;
} {
  return usePlants({ areaId });
}

/** Plants that have no area assigned (areaId === null). Sorted by name. */
export function usePlantsWithNoArea(): {
  plants: Plant[];
  loading: boolean;
} {
  return usePlants({ areaId: null });
}

