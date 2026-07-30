/**
 * The sync engine's view of "an entity type": how to list every local
 * instance, how to apply a batch of pulled changes, and how to convert
 * to/from the wire shape. One adapter per wire `type`; the engine never
 * imports a repository or a codec directly.
 */
import {
  getAllAreas,
  applyRemoteAreas,
  getAllPlants,
  applyRemotePlants,
  getAllLocations,
  applyRemoteLocations,
  getAllReminders,
  applyRemoteReminders,
} from '../storage';
import type { Area, Plant, Location, Reminder } from '../models';
import { areaToWire, areaFromWire } from './mapping/area';
import { plantToWire, plantFromWire } from './mapping/plant';
import { locationToWire, locationFromWire } from './mapping/location';
import { reminderToWire, reminderFromWire } from './mapping/reminder';
import {
  attachAreaPhotoBlobIds,
  resolveAreaPhotoBlobIds,
  reconcileAreaPhoto,
  attachPlantPhotoBlobIds,
  resolvePlantPhotoBlobIds,
  reconcilePlantPhotos,
} from './blobs/photoFields';
import type { Resolved } from './blobs/photoFields';

export type SyncType = 'area' | 'plant' | 'location' | 'reminder';

export const SYNC_TYPES: readonly SyncType[] = ['area', 'plant', 'location', 'reminder'];

export interface RemoteChange {
  id: string;
  deleted: boolean;
  data?: unknown;
}

export interface EntityAdapter {
  getAll(): Promise<Array<{ id: string }>>;
  applyRemote(changes: RemoteChange[]): Promise<void>;
  toWire(entity: unknown): Record<string, unknown>;
  fromWire(id: string, data: Record<string, unknown>): unknown;
  /** Only area/plant implement these — the types with a photo to sync. */
  attachBlobFields?(wireData: Record<string, unknown>, entity: unknown): Promise<Record<string, unknown>>;
  resolveBlobFields?(entity: unknown, wireData: Record<string, unknown>): Promise<Resolved<unknown>>;
  /**
   * Download and patch in any blobs `resolveBlobFields` reported as
   * pending. Called by the engine strictly *after* its own write for this
   * pull has committed — see `sync/blobs/photoFields.ts` for why the
   * ordering is load-bearing, not cosmetic.
   */
  reconcileBlobFields?(id: string, pendingBlobIds: string[]): Promise<void>;
}

function adapter<T extends { id: string }>(
  getAll: () => Promise<T[]>,
  applyRemote: (changes: Array<{ id: string; deleted: boolean; data?: T }>) => Promise<void>,
  toWire: (entity: T) => Record<string, unknown>,
  fromWire: (id: string, data: Record<string, unknown>) => T,
  blobFields?: {
    attach: (wireData: Record<string, unknown>, entity: T) => Promise<Record<string, unknown>>;
    resolve: (entity: T, wireData: Record<string, unknown>) => Promise<Resolved<T>>;
    reconcile: (id: string, pendingBlobIds: string[]) => Promise<void>;
  },
): EntityAdapter {
  return {
    getAll,
    applyRemote: (changes) =>
      applyRemote(changes.map((c) => ({ id: c.id, deleted: c.deleted, data: c.data as T | undefined }))),
    toWire: (entity) => toWire(entity as T),
    fromWire,
    attachBlobFields: blobFields
      ? (wireData, entity) => blobFields.attach(wireData, entity as T)
      : undefined,
    resolveBlobFields: blobFields
      ? (entity, wireData) => blobFields.resolve(entity as T, wireData)
      : undefined,
    reconcileBlobFields: blobFields ? blobFields.reconcile : undefined,
  };
}

export const ENTITY_ADAPTERS: Record<SyncType, EntityAdapter> = {
  area: adapter<Area>(getAllAreas, applyRemoteAreas, areaToWire, areaFromWire, {
    attach: attachAreaPhotoBlobIds,
    resolve: resolveAreaPhotoBlobIds,
    reconcile: (id, pendingBlobIds) => reconcileAreaPhoto(id, pendingBlobIds[0]),
  }),
  plant: adapter<Plant>(getAllPlants, applyRemotePlants, plantToWire, plantFromWire, {
    attach: attachPlantPhotoBlobIds,
    resolve: resolvePlantPhotoBlobIds,
    reconcile: reconcilePlantPhotos,
  }),
  location: adapter<Location>(getAllLocations, applyRemoteLocations, locationToWire, locationFromWire),
  reminder: adapter<Reminder>(getAllReminders, applyRemoteReminders, reminderToWire, reminderFromWire),
};

export function isSyncType(value: string): value is SyncType {
  return (SYNC_TYPES as readonly string[]).includes(value);
}
