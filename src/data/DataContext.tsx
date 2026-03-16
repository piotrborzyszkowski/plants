/**
 * DataContext — single React context providing all local Area & Plant
 * state plus CRUD action methods.
 *
 * Wrap your app in <DataProvider> and consume via the `useData()` hook
 * (or the convenience hooks in ./hooks.ts).
 */
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type {
  Area,
  CreateAreaInput,
  UpdateAreaInput,
  Plant,
  CreatePlantInput,
  UpdatePlantInput,
} from '../models';
import * as AreaRepo from '../storage/areaRepository';
import * as PlantRepo from '../storage/plantRepository';

// ──────────────────────── Context shape ──────────────────────────

export interface DataContextValue {
  // ── State ──
  areas: Area[];
  plants: Plant[];
  loading: boolean;

  // ── Area actions ──
  addArea: (input: CreateAreaInput) => Promise<Area>;
  editArea: (id: string, changes: UpdateAreaInput) => Promise<Area | null>;
  removeArea: (id: string) => Promise<boolean>;

  // ── Plant actions ──
  addPlant: (input: CreatePlantInput) => Promise<Plant>;
  editPlant: (id: string, changes: UpdatePlantInput) => Promise<Plant | null>;
  removePlant: (id: string) => Promise<boolean>;

  /** Re-read everything from storage. Useful after an external change. */
  refresh: () => Promise<void>;
}

const DataContext = createContext<DataContextValue | null>(null);

// ──────────────────────── Provider ───────────────────────────────

export const DataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [areas, setAreas] = useState<Area[]>([]);
  const [plants, setPlants] = useState<Plant[]>([]);
  const [loading, setLoading] = useState(true);

  // ── Initial load ──

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [loadedAreas, loadedPlants] = await Promise.all([
        AreaRepo.getAllAreas(),
        PlantRepo.getAllPlants(),
      ]);
      setAreas(loadedAreas);
      setPlants(loadedPlants);
    } catch (error) {
      console.error('[DataProvider] Failed to load data:', error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // ── Area actions (optimistic update, then persist) ──

  const addArea = useCallback(async (input: CreateAreaInput): Promise<Area> => {
    const created = await AreaRepo.createArea(input);
    setAreas((prev) => [...prev, created]);
    return created;
  }, []);

  const editArea = useCallback(
    async (id: string, changes: UpdateAreaInput): Promise<Area | null> => {
      const updated = await AreaRepo.updateArea(id, changes);
      if (updated) {
        setAreas((prev) => prev.map((a) => (a.id === id ? updated : a)));
      }
      return updated;
    },
    [],
  );

  const removeArea = useCallback(async (id: string): Promise<boolean> => {
    const removed = await AreaRepo.deleteArea(id);
    if (removed) {
      setAreas((prev) => prev.filter((a) => a.id !== id));
    }
    return removed;
  }, []);

  // ── Plant actions ──

  const addPlant = useCallback(async (input: CreatePlantInput): Promise<Plant> => {
    const created = await PlantRepo.createPlant(input);
    setPlants((prev) => [...prev, created]);
    return created;
  }, []);

  const editPlant = useCallback(
    async (id: string, changes: UpdatePlantInput): Promise<Plant | null> => {
      const updated = await PlantRepo.updatePlant(id, changes);
      if (updated) {
        setPlants((prev) => prev.map((p) => (p.id === id ? updated : p)));
      }
      return updated;
    },
    [],
  );

  const removePlant = useCallback(async (id: string): Promise<boolean> => {
    const removed = await PlantRepo.deletePlant(id);
    if (removed) {
      setPlants((prev) => prev.filter((p) => p.id !== id));
    }
    return removed;
  }, []);

  // ── Memoised value ──

  const value = useMemo<DataContextValue>(
    () => ({
      areas,
      plants,
      loading,
      addArea,
      editArea,
      removeArea,
      addPlant,
      editPlant,
      removePlant,
      refresh: loadData,
    }),
    [areas, plants, loading, addArea, editArea, removeArea, addPlant, editPlant, removePlant, loadData],
  );

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
};

// ──────────────────────── Hook ───────────────────────────────────

/** Low-level hook — returns the full DataContext. Prefer the convenience hooks. */
export function useData(): DataContextValue {
  const ctx = useContext(DataContext);
  if (!ctx) {
    throw new Error('useData must be used within a <DataProvider>');
  }
  return ctx;
}

