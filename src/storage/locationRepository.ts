/**
 * Persistence for the places whose climate the app knows about.
 *
 * Stored as a **list** even though the interface offers one, because
 * the alternative is discovering the need for a second location after
 * there is user data to migrate. Everything here already works for
 * several; `ConditionsContext` is what currently narrows it to one.
 *
 * The active location is remembered separately: which place the user is
 * currently working in is a session preference, not a property of any
 * location.
 */
import * as Crypto from 'expo-crypto';
import type {
  CreateLocationInput,
  Location,
  UpdateLocationInput,
} from '../models';
import { getItem, setItem, removeItem } from './asyncStorageClient';
import { ensureCurrentSchema } from './schemaVersion';
import { isValidConditions } from './conditionsRepository';

const LOCATIONS_KEY = 'locations';
const ACTIVE_KEY = 'locations/active';

async function readAll(): Promise<Location[]> {
  await ensureCurrentSchema();
  const stored = (await getItem<Location[]>(LOCATIONS_KEY)) ?? [];
  // The API rejects a mismatched conditions branch with a 400 rather
  // than ignoring it, so a location that cannot be sent is not a
  // location — same guard the single-value store applied.
  return stored.filter((location) => isValidConditions(location?.conditions));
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

export async function createLocation(input: CreateLocationInput): Promise<Location> {
  if (!isValidConditions(input.conditions)) {
    throw new Error('Conditions must have exactly the branch matching their setting.');
  }
  const now = new Date().toISOString();
  const location: Location = {
    id: Crypto.randomUUID(),
    ...input,
    createdAt: now,
    updatedAt: now,
  };
  const locations = await readAll();
  await writeAll([...locations, location]);
  return location;
}

export async function updateLocation(
  id: string,
  changes: UpdateLocationInput,
): Promise<Location | null> {
  if (changes.conditions && !isValidConditions(changes.conditions)) {
    throw new Error('Conditions must have exactly the branch matching their setting.');
  }
  const locations = await readAll();
  const index = locations.findIndex((l) => l.id === id);
  if (index === -1) return null;

  const updated: Location = {
    ...locations[index],
    ...changes,
    updatedAt: new Date().toISOString(),
  };
  locations[index] = updated;
  await writeAll(locations);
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

  await writeAll(remaining);
  if ((await getActiveLocationId()) === id) await setActiveLocationId(null);
  return true;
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
 * This is what keeps a one-location UI honest on a many-location model
 * — every caller that has no location in hand lands here rather than
 * inventing its own rule.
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
