/**
 * Plant repository — CRUD operations backed by AsyncStorage.
 *
 * All plants are stored as a single JSON array under the "plants" key.
 */
import * as Crypto from 'expo-crypto';
import type { Plant, CreatePlantInput, UpdatePlantInput } from '../models';
import { PlantStatus } from '../models';
import { getItem, setItem } from './asyncStorageClient';

const STORAGE_KEY = 'plants';

// ──────────────────────── Helpers ────────────────────────────────

async function readAll(): Promise<Plant[]> {
  return (await getItem<Plant[]>(STORAGE_KEY)) ?? [];
}

async function writeAll(plants: Plant[]): Promise<void> {
  await setItem(STORAGE_KEY, plants);
}

// ──────────────────────── Filters ────────────────────────────────

export interface PlantFilters {
  areaId?: string | null;
  status?: PlantStatus;
}

// ──────────────────────── Public API ─────────────────────────────

/** Get every stored plant, optionally filtered by area and/or status. */
export async function getAllPlants(filters?: PlantFilters): Promise<Plant[]> {
  let plants = await readAll();

  if (filters?.areaId !== undefined) {
    plants = plants.filter((p) => p.areaId === filters.areaId);
  }
  if (filters?.status !== undefined) {
    plants = plants.filter((p) => p.status === filters.status);
  }

  return plants;
}

/** Get a single plant by id, or `null` if not found. */
export async function getPlantById(id: string): Promise<Plant | null> {
  const plants = await readAll();
  return plants.find((p) => p.id === id) ?? null;
}

/** Get all plants belonging to a specific area. */
export async function getPlantsByAreaId(areaId: string): Promise<Plant[]> {
  return getAllPlants({ areaId });
}

/** Create a new plant and persist it. Returns the created plant. */
export async function createPlant(input: CreatePlantInput): Promise<Plant> {
  const now = new Date().toISOString();
  const plant: Plant = {
    id: Crypto.randomUUID(),
    ...input,
    createdAt: now,
    updatedAt: now,
  };
  const plants = await readAll();
  plants.push(plant);
  await writeAll(plants);
  return plant;
}

/** Update an existing plant. Returns the updated plant or `null` if not found. */
export async function updatePlant(
  id: string,
  changes: UpdatePlantInput,
): Promise<Plant | null> {
  const plants = await readAll();
  const idx = plants.findIndex((p) => p.id === id);
  if (idx === -1) return null;

  const updated: Plant = {
    ...plants[idx],
    ...changes,
    updatedAt: new Date().toISOString(),
  };
  plants[idx] = updated;
  await writeAll(plants);
  return updated;
}

/** Delete a plant by id. Returns `true` if it existed and was removed. */
export async function deletePlant(id: string): Promise<boolean> {
  const plants = await readAll();
  const filtered = plants.filter((p) => p.id !== id);
  if (filtered.length === plants.length) return false;
  await writeAll(filtered);
  return true;
}
