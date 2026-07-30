/**
 * Persistence for the places whose climate the app knows about.
 *
 * Stored as a **list** holding at most one location per kind. The cap
 * is a rule here rather than a shape — two records, not a
 * `{ garden, home }` pair — so admitting an allotment later is deleting
 * a check, not migrating user data.
 *
 * Two invariants are enforced on every write, because both produce a
 * 400 from the API rather than a silent ignore:
 *
 * - **The branch matches the setting** ({@link isValidConditions}).
 * - **The setting matches the kind** — a garden holds outdoor
 *   conditions, a home holds indoor ones. Without this a "garden"
 *   could carry indoor humidity and every hardiness answer for it
 *   would be drawn from the wrong branch.
 *
 * The active location is remembered separately: which place the user is
 * currently working in is a session preference, not a property of any
 * location.
 */
import * as Crypto from 'expo-crypto';
import { LOCATION_SETTINGS } from '../models';
import type {
  CreateLocationInput,
  Location,
  LocationKind,
  UpdateLocationInput,
} from '../models';
import { getItem, setItem, removeItem } from './asyncStorageClient';
import { ensureCurrentSchema } from './schemaVersion';
import { isValidConditions } from './conditionsRepository';
import * as SyncJournal from './syncJournal';
import { emitLocalWrite } from '../sync/localWriteBus';

const LOCATIONS_KEY = 'locations';
const ACTIVE_KEY = 'locations/active';
const SYNC_TYPE = 'location';

/** True when the conditions are valid *and* belong to this kind. */
export function matchesKind(
  kind: LocationKind,
  conditions: unknown,
): conditions is Location['conditions'] {
  return (
    isValidConditions(conditions) && conditions.setting === LOCATION_SETTINGS[kind]
  );
}

async function readAll(): Promise<Location[]> {
  await ensureCurrentSchema();
  const stored = (await getItem<Location[]>(LOCATIONS_KEY)) ?? [];
  // A record that disagrees with itself cannot be sent, so it is not a
  // location. Checked on the way out because a half-finished edit or an
  // older build is easier to drop here than to defend against at every
  // call site.
  return stored.filter(
    (location) => !!location && matchesKind(location.kind, location.conditions),
  );
}

async function writeAll(locations: Location[]): Promise<void> {
  await ensureCurrentSchema();
  await setItem(LOCATIONS_KEY, locations);
}

/** Every location, oldest first. */
export async function getAllLocations(): Promise<Location[]> {
  return readAll();
}

export async function getLocationById(id: string): Promise<Location | null> {
  const locations = await readAll();
  return locations.find((l) => l.id === id) ?? null;
}

/** The user's garden, or their home. At most one of each exists. */
export async function getLocationByKind(kind: LocationKind): Promise<Location | null> {
  const locations = await readAll();
  return locations.find((l) => l.kind === kind) ?? null;
}

export async function createLocation(input: CreateLocationInput): Promise<Location> {
  if (!matchesKind(input.kind, input.conditions)) {
    throw new Error(
      `A ${input.kind} must hold ${LOCATION_SETTINGS[input.kind]} conditions with exactly that branch.`,
    );
  }
  const locations = await readAll();
  // One per kind. The caller wanting to change a garden should update
  // the one that exists — a second would make "the garden" ambiguous
  // for every area that resolves by kind.
  if (locations.some((l) => l.kind === input.kind)) {
    throw new Error(`A ${input.kind} already exists.`);
  }

  const now = new Date().toISOString();
  const location: Location = {
    id: Crypto.randomUUID(),
    ...input,
    createdAt: now,
    updatedAt: now,
  };
  await SyncJournal.markDirty(SYNC_TYPE, location.id);
  await writeAll([...locations, location]);
  emitLocalWrite('location');
  return location;
}

export async function updateLocation(
  id: string,
  changes: UpdateLocationInput,
): Promise<Location | null> {
  const locations = await readAll();
  const index = locations.findIndex((l) => l.id === id);
  if (index === -1) return null;

  const updated: Location = {
    ...locations[index],
    ...changes,
    updatedAt: new Date().toISOString(),
  };
  // Checked against the merged record: a change to either half can
  // break the pairing, and only the result of the merge is the truth.
  if (!matchesKind(updated.kind, updated.conditions)) {
    throw new Error(
      `A ${updated.kind} must hold ${LOCATION_SETTINGS[updated.kind]} conditions with exactly that branch.`,
    );
  }
  if (locations.some((l) => l.kind === updated.kind && l.id !== id)) {
    throw new Error(`A ${updated.kind} already exists.`);
  }

  await SyncJournal.markDirty(SYNC_TYPE, id);
  locations[index] = updated;
  await writeAll(locations);
  emitLocalWrite('location');
  return updated;
}

/**
 * Remove a location. Areas pointing at it fall back to the default,
 * which is the same behaviour as an area that never named one.
 */
export async function deleteLocation(id: string): Promise<boolean> {
  const locations = await readAll();
  const remaining = locations.filter((l) => l.id !== id);
  if (remaining.length === locations.length) return false;

  await SyncJournal.markDeleted(SYNC_TYPE, id);
  await writeAll(remaining);
  emitLocalWrite('location');
  if ((await getActiveLocationId()) === id) await setActiveLocationId(null);
  return true;
}

// ──────────────────────── Sync ────────────────────────────────────

/**
 * Apply pulled changes from the server, bypassing the dirty-tracking
 * above. Used only by the sync engine — see `areaRepository.applyRemoteAreas`
 * for why the public mutators must not be reused here.
 */
export async function applyRemoteLocations(
  changes: Array<{ id: string; deleted: boolean; data?: Location }>,
): Promise<void> {
  const locations = await readAll();
  const byId = new Map(locations.map((l) => [l.id, l] as const));
  for (const change of changes) {
    if (change.deleted) {
      byId.delete(change.id);
    } else if (change.data && matchesKind(change.data.kind, change.data.conditions)) {
      byId.set(change.id, change.data);
    }
  }
  await writeAll(Array.from(byId.values()));
}

/** The location the user is currently working in, if one was chosen. */
export async function getActiveLocationId(): Promise<string | null> {
  await ensureCurrentSchema();
  return (await getItem<string>(ACTIVE_KEY)) ?? null;
}

export async function setActiveLocationId(id: string | null): Promise<void> {
  await ensureCurrentSchema();
  if (id === null) {
    await removeItem(ACTIVE_KEY);
    return;
  }
  await setItem(ACTIVE_KEY, id);
}

/**
 * The location an unqualified question refers to: the chosen one, or
 * the first, or none at all.
 *
 * The last resort, for a question with no area and no kind behind it —
 * "identify this photo". Anything that knows which spot it is asking
 * about should resolve by kind instead (`services/locations`).
 */
export async function getDefaultLocation(): Promise<Location | null> {
  const locations = await readAll();
  if (!locations.length) return null;

  const activeId = await getActiveLocationId();
  return locations.find((l) => l.id === activeId) ?? locations[0];
}

/** Forget every location. */
export async function clearLocations(): Promise<void> {
  await ensureCurrentSchema();
  await removeItem(LOCATIONS_KEY);
  await removeItem(ACTIVE_KEY);
}
