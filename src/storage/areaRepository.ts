/**
 * Area repository — CRUD operations backed by AsyncStorage.
 *
 * All areas are stored as a single JSON array under the "areas" key.
 * This keeps things simple for Alpha1; for larger datasets the strategy
 * can be changed without touching the consumers of this module.
 */
import * as Crypto from 'expo-crypto';
import type { Area, CreateAreaInput, UpdateAreaInput } from '../models';
import { getItem, setItem } from './asyncStorageClient';
import { ensureCurrentSchema } from './schemaVersion';
import * as SyncJournal from './syncJournal';
import { emitLocalWrite } from '../sync/localWriteBus';

const STORAGE_KEY = 'areas';
const SYNC_TYPE = 'area';

// ──────────────────────── Helpers ────────────────────────────────

async function readAll(): Promise<Area[]> {
  // Data written at another schema version is dropped rather than read
  // back at the wrong shape.
  await ensureCurrentSchema();
  return (await getItem<Area[]>(STORAGE_KEY)) ?? [];
}

async function writeAll(areas: Area[]): Promise<void> {
  await ensureCurrentSchema();
  await setItem(STORAGE_KEY, areas);
}

// ──────────────────────── Public API ─────────────────────────────

/** Get every stored area. */
export async function getAllAreas(): Promise<Area[]> {
  return readAll();
}

/** Get a single area by id, or `null` if not found. */
export async function getAreaById(id: string): Promise<Area | null> {
  const areas = await readAll();
  return areas.find((a) => a.id === id) ?? null;
}

/** Create a new area and persist it. Returns the created area. */
export async function createArea(input: CreateAreaInput): Promise<Area> {
  const now = new Date().toISOString();
  const area: Area = {
    id: Crypto.randomUUID(),
    ...input,
    createdAt: now,
    updatedAt: now,
  };
  await SyncJournal.markDirty(SYNC_TYPE, area.id);
  const areas = await readAll();
  areas.push(area);
  await writeAll(areas);
  emitLocalWrite('area');
  return area;
}

/** Update an existing area. Returns the updated area or `null` if not found. */
export async function updateArea(
  id: string,
  changes: UpdateAreaInput,
): Promise<Area | null> {
  const areas = await readAll();
  const idx = areas.findIndex((a) => a.id === id);
  if (idx === -1) return null;

  const updated: Area = {
    ...areas[idx],
    ...changes,
    updatedAt: new Date().toISOString(),
  };
  await SyncJournal.markDirty(SYNC_TYPE, id);
  areas[idx] = updated;
  await writeAll(areas);
  emitLocalWrite('area');
  return updated;
}

/** Delete an area by id. Returns `true` if it existed and was removed. */
export async function deleteArea(id: string): Promise<boolean> {
  const areas = await readAll();
  const filtered = areas.filter((a) => a.id !== id);
  if (filtered.length === areas.length) return false;
  await SyncJournal.markDeleted(SYNC_TYPE, id);
  await writeAll(filtered);
  emitLocalWrite('area');
  return true;
}

// ──────────────────────── Sync ────────────────────────────────────

/**
 * Apply pulled changes from the server, bypassing the dirty-tracking
 * above. Used only by the sync engine — routing a pull through the public
 * mutators would re-mark every applied change dirty and re-trigger a save
 * sync, so the pull queue would never drain.
 */
export async function applyRemoteAreas(
  changes: Array<{ id: string; deleted: boolean; data?: Area }>,
): Promise<void> {
  const areas = await readAll();
  const byId = new Map(areas.map((a) => [a.id, a] as const));
  for (const change of changes) {
    if (change.deleted) {
      byId.delete(change.id);
    } else if (change.data) {
      byId.set(change.id, change.data);
    }
  }
  await writeAll(Array.from(byId.values()));
}
