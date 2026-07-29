/**
 * Which climate an AI call should be answered against.
 *
 * The app knows two places — the garden and the home — and an area
 * belongs to one of them. Getting this wrong is not cosmetic: judging a
 * balcony against indoor humidity, or a windowsill against a USDA zone,
 * makes every hardiness verdict for it wrong.
 *
 * Resolution runs in three steps, most specific first:
 *
 * 1. **The area's own `locationId`**, when it has one — set at creation
 *    against a location that already existed.
 * 2. **The location whose kind matches the area's setting** — an
 *    outdoor area belongs to the garden, an indoor one to the home.
 *    This is what covers an area created before its location was set
 *    up, and it is the contract's own advice: hold profiles by setting
 *    and pick the one matching the area (`docs/MOBILE_API.md` §5).
 * 3. **Nothing.** The call goes without conditions rather than with
 *    somebody else's.
 *
 * Every caller that needs conditions goes through here rather than
 * reaching for "the" stored conditions, so a third location is a change
 * to this file and the UI, and nothing else.
 */

import { LOCATION_SETTINGS } from '../models';
import type { Area, Location, LocationKind } from '../models';
import type { LocalConditions } from '../api';
import {
  createLocation,
  getAllLocations,
  getDefaultLocation,
  getLocationById,
  getLocationByKind,
  updateLocation,
} from '../storage/locationRepository';

/** The kind a spot with this setting belongs to. */
export function kindForSetting(setting: 'indoor' | 'outdoor'): LocationKind {
  return setting === 'indoor' ? 'home' : 'garden';
}

/** An area, as much of one as resolution needs. */
export type AreaRef = Pick<Area, 'locationId' | 'conditions'>;

/**
 * The rule itself, over locations already in hand.
 *
 * Pure so that React can apply it during render — the context holds
 * every location anyway — while the async wrappers below serve callers
 * that must read storage first. One rule, one implementation.
 */
export function resolveLocation(
  locations: Location[],
  area?: AreaRef | null,
): Location | null {
  if (area?.locationId) {
    const named = locations.find((l) => l.id === area.locationId);
    // A dangling id means the location was deleted. Falling through to
    // the setting match is better than answering with nothing.
    if (named) return named;
  }
  if (area?.conditions?.setting) {
    const kind = kindForSetting(area.conditions.setting);
    // No fallback across kinds: a windowsill answered against the
    // garden's climate zone is worse than one answered against nothing.
    return locations.find((l) => l.kind === kind) ?? null;
  }
  return locations[0] ?? null;
}

/** The location an area belongs to, by id or by matching setting. */
export async function locationForArea(
  area?: AreaRef | null,
): Promise<Location | null> {
  if (area?.locationId) {
    const named = await getLocationById(area.locationId);
    if (named) return named;
  }
  if (area?.conditions?.setting) {
    return getLocationByKind(kindForSetting(area.conditions.setting));
  }
  return getDefaultLocation();
}

/**
 * The conditions to send for an area.
 *
 * An area with no setting of its own falls back to the default
 * location, which is the best available answer for a spot the app knows
 * nothing about.
 */
export async function conditionsForArea(
  area?: AreaRef | null,
): Promise<LocalConditions | null> {
  return (await locationForArea(area))?.conditions ?? null;
}

/** The conditions for an unqualified question — no area in hand. */
export async function defaultConditions(): Promise<LocalConditions | null> {
  return (await getDefaultLocation())?.conditions ?? null;
}

/** What the describe-it flow produced, stored alongside the conditions. */
export type LocationNotes = Pick<
  Location,
  'description' | 'interpretation' | 'assumptions' | 'confidence'
>;

/**
 * Store conditions for one of the user's places, creating it if it is
 * the first time they have described it.
 *
 * Keyed by kind rather than by id: the conditions screen is opened
 * *for* the garden or *for* the home, and the record either exists or
 * is about to.
 */
export async function saveConditionsForKind(
  kind: LocationKind,
  conditions: LocalConditions,
  notes?: LocationNotes,
): Promise<Location> {
  if (conditions.setting !== LOCATION_SETTINGS[kind]) {
    throw new Error(
      `A ${kind} must hold ${LOCATION_SETTINGS[kind]} conditions, not ${conditions.setting}.`,
    );
  }

  const existing = await getLocationByKind(kind);
  if (existing) {
    const updated = await updateLocation(existing.id, { conditions, ...notes });
    // Only null if it vanished between the read and the write; creating
    // one is better than dropping what the user just entered.
    if (updated) return updated;
  }

  return createLocation({ kind, conditions, ...notes });
}

/** Every location the user has set up. */
export async function listLocations(): Promise<Location[]> {
  return getAllLocations();
}
