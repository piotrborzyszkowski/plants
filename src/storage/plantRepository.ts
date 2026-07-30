/**
 * Plant repository — CRUD operations backed by AsyncStorage.
 *
 * All plants are stored as a single JSON array under the "plants" key.
 */
import * as Crypto from 'expo-crypto';
import type { Plant, CreatePlantInput, UpdatePlantInput } from '../models';
import { PlantStatus } from '../models';
import { getItem, setItem } from './asyncStorageClient';
import { ensureCurrentSchema } from './schemaVersion';
import * as SyncJournal from './syncJournal';
import { emitLocalWrite } from '../sync/localWriteBus';

const STORAGE_KEY = 'plants';
const SYNC_TYPE = 'plant';

// ──────────────────────── Helpers ────────────────────────────────

/**
 * Apply defaults to records that pre-date the quantity model so existing
 * data is never broken when the schema evolves.
 */
function applyDefaults(raw: any): Plant {
  return {
    quantityMode: 'single',
    quantity: null,
    ...raw,
  } as Plant;
}

async function readAll(): Promise<Plant[]> {
  // Data written at another schema version is dropped rather than read
  // back at the wrong shape.
  await ensureCurrentSchema();
  const raw = (await getItem<any[]>(STORAGE_KEY)) ?? [];
  return raw.map(applyDefaults);
}

async function writeAll(plants: Plant[]): Promise<void> {
  await ensureCurrentSchema();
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
  await SyncJournal.markDirty(SYNC_TYPE, plant.id);
  const plants = await readAll();
  plants.push(plant);
  await writeAll(plants);
  emitLocalWrite('plant');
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
  await SyncJournal.markDirty(SYNC_TYPE, id);
  plants[idx] = updated;
  await writeAll(plants);
  emitLocalWrite('plant');
  return updated;
}

/**
 * Atomically create a copy of an existing plant with the supplied field
 * overrides. Useful for the "Move some" split flow.
 *
 * Returns the newly created copy, or `null` if the source plant was not found.
 */
export async function copyPlant(
  sourceId: string,
  overrides: Partial<Omit<Plant, 'id' | 'createdAt' | 'updatedAt'>>,
): Promise<Plant | null> {
  const plants = await readAll();
  const source = plants.find((p) => p.id === sourceId);
  if (!source) return null;

  const now = new Date().toISOString();
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { id: _id, createdAt: _createdAt, updatedAt: _updatedAt, ...rest } = source;
  const copy: Plant = {
    ...rest,
    ...overrides,
    id: Crypto.randomUUID(),
    createdAt: now,
    updatedAt: now,
  };
  await SyncJournal.markDirty(SYNC_TYPE, copy.id);
  plants.push(copy);
  await writeAll(plants);
  emitLocalWrite('plant');
  return copy;
}

/** Delete a plant by id. Returns `true` if it existed and was removed. */
export async function deletePlant(id: string): Promise<boolean> {
  const plants = await readAll();
  const filtered = plants.filter((p) => p.id !== id);
  if (filtered.length === plants.length) return false;
  await SyncJournal.markDeleted(SYNC_TYPE, id);
  await writeAll(filtered);
  emitLocalWrite('plant');
  return true;
}

// ──────────────────────── Sync ────────────────────────────────────

/**
 * Apply pulled changes from the server, bypassing the dirty-tracking
 * above. Used only by the sync engine — see `areaRepository.applyRemoteAreas`
 * for why the public mutators must not be reused here.
 */
export async function applyRemotePlants(
  changes: Array<{ id: string; deleted: boolean; data?: Plant }>,
): Promise<void> {
  const plants = await readAll();
  const byId = new Map(plants.map((p) => [p.id, p] as const));
  for (const change of changes) {
    if (change.deleted) {
      byId.delete(change.id);
    } else if (change.data) {
      byId.set(change.id, change.data);
    }
  }
  await writeAll(Array.from(byId.values()));
}
