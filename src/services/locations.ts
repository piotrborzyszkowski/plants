/**
 * Which climate an AI call should be answered against.
 *
 * With one location this is trivial and invisible. With two it is the
 * whole point: a bed at the allotment must not be judged against the
 * home's zone, or every hardiness verdict for it is wrong.
 *
 * Every caller that needs conditions goes through here rather than
 * reaching for "the" stored conditions, so adding a location switcher
 * later is a UI change and nothing more.
 */

import { DEFAULT_LOCATION_NAME } from '../models';
import type { Area, Location } from '../models';
import type { LocalConditions } from '../api';
import {
  createLocation,
  getAllLocations,
  getDefaultLocation,
  getLocationById,
  updateLocation,
} from '../storage/locationRepository';

/**
 * The conditions to send for an area.
 *
 * Falls back to the default location when the area names none, which
 * is every area today.
 */
export async function conditionsForArea(
  area?: Pick<Area, 'locationId'> | null,
): Promise<LocalConditions | null> {
  const location = area?.locationId ? await getLocationById(area.locationId) : null;
  return (location ?? (await getDefaultLocation()))?.conditions ?? null;
}

/** The conditions for an unqualified question — no area in hand. */
export async function defaultConditions(): Promise<LocalConditions | null> {
  return (await getDefaultLocation())?.conditions ?? null;
}

/**
 * Store conditions for the location in play, creating the first one if
 * there is none.
 *
 * This is what the conditions screen calls. It reads as "save my
 * conditions" and behaves as "update this location", which is exactly
 * the seam a location switcher would need.
 */
export async function saveConditionsForLocation(
  conditions: LocalConditions,
  locationId?: string,
): Promise<Location> {
  const target = locationId
    ? await getLocationById(locationId)
    : await getDefaultLocation();

  if (target) {
    const updated = await updateLocation(target.id, { conditions });
    // Only null if it vanished between the read and the write; creating
    // one is better than dropping what the user just entered.
    if (updated) return updated;
  }

  return createLocation({ name: DEFAULT_LOCATION_NAME, conditions });
}

/** Every location, for a future switcher. */
export async function listLocations(): Promise<Location[]> {
  return getAllLocations();
}
