/**
 * Domain model types for Plantera Alpha1.
 *
 * Local-only data model for Areas and Plants.
 *
 * Care is **structured**, not prose. The API answers in enums and
 * numbers; storing that as sentences threw away everything a schedule
 * is built from and forced a lossy round-trip back out again. The one
 * remaining free-text care field is `CareOverrides.note`, for what
 * enums genuinely cannot express.
 */

// `aiTypes` is a pure type module with no imports of its own, so reusing
// its vocabulary here costs nothing at runtime and keeps one definition
// of a compass point / a care profile rather than two that can drift.
import type {
  CompassPoint,
  LocalConditions,
  PlantIdentity,
  PlantProfile,
} from '../api/aiTypes';

// ──────────────────────────── Enums ──────────────────────────────

/** Status of a plant in the user's collection. */
export enum PlantStatus {
  /** User plans to get / plant this — not yet physically present. */
  PLANNED = 'PLANNED',
  /** Plant is physically present and being cared for. */
  EXISTING = 'EXISTING',
}

/**
 * Derived health / attention state for a plant.
 *
 * This is NOT persisted — it is computed at read time by
 * `derivePlantHealth()` so the UI can show the correct chip.
 * Only HEALTHY and ATTENTION are visible in Alpha1; CRITICAL
 * is reserved for future sensor / diagnostic data.
 */
export enum PlantHealth {
  HEALTHY = 'HEALTHY',
  ATTENTION = 'ATTENTION',
  CRITICAL = 'CRITICAL',
}

/**
 * Derive the health state of a plant from its current data.
 *
 * Heuristic (Alpha1):
 *  – ATTENTION: nothing is known about how to water or light it.
 *  – HEALTHY: everything else.
 *
 * Either source counts — a fetched care profile or the user's own
 * entries — because the question is whether the app knows how to look
 * after the plant, not where the answer came from.
 *
 * When real health signals (sensors, care logs, diagnostics) are
 * available, only this function needs to change.
 */
export function derivePlantHealth(plant: Plant): PlantHealth {
  const knowsWatering = !!plant.care || !!plant.careOverrides?.watering;
  const knowsLight = !!plant.care || !!plant.careOverrides?.light;
  if (!knowsWatering || !knowsLight) return PlantHealth.ATTENTION;
  return PlantHealth.HEALTHY;
}

// ────────────────────────── Location ─────────────────────────────

/**
 * Which of the user's places this is.
 *
 * Two today, and they are the two that cover a house with a garden. The
 * type is a union rather than a boolean because the third — an
 * allotment, a second home — is a value added here plus a label, not a
 * reshaping of everything that reads it.
 *
 * The kind *is* the setting, named the way a person would name it: a
 * garden is outdoors and a home is indoors, and the pairing is enforced
 * rather than assumed (see `locationRepository`).
 */
export type LocationKind = 'garden' | 'home';

/** What each kind is called on screen. Predefined — never user-typed. */
export const LOCATION_LABELS: Record<LocationKind, string> = {
  garden: 'Garden',
  home: 'Home',
};

/** The setting a kind's conditions must carry. */
export const LOCATION_SETTINGS: Record<LocationKind, 'indoor' | 'outdoor'> = {
  garden: 'outdoor',
  home: 'indoor',
};

/**
 * One place whose climate is its own: the garden, the house, later an
 * allotment.
 *
 * The app offers two, which is what a house with a garden needs — but a
 * *list* is the right model, because the alternative is discovering the
 * need for a third after there is user data to migrate. The contract's
 * own guidance is to store N locations × N areas from the start
 * (`docs/MOBILE_API.md` §5).
 *
 * Everything past `conditions` is what the describe-it flow produced.
 * It is kept so re-editing can re-run the interpreter on the original
 * sentence rather than reverse-engineering prose from the struct.
 */
export interface Location {
  id: string;
  /** Which place this is. Its label comes from {@link LOCATION_LABELS}. */
  kind: LocationKind;
  /** What the AI calls need: setting, zone, wind, soil. */
  conditions: LocalConditions;
  /** The sentence the user typed, for re-editing. */
  description?: string;
  /** The model's readback, for display. */
  interpretation?: string;
  /** What the model guessed rather than was told. */
  assumptions?: string[];
  /** How sure the model was — sets the tone of the confirm screen. */
  confidence?: 'high' | 'medium' | 'low';
  /** ISO-8601 timestamp. */
  createdAt: string;
  /** ISO-8601 timestamp. */
  updatedAt: string;
}

export type CreateLocationInput = Omit<Location, 'id' | 'createdAt' | 'updatedAt'>;
export type UpdateLocationInput = Partial<
  Omit<Location, 'id' | 'createdAt' | 'updatedAt'>
>;

// ──────────────────────────── Area ───────────────────────────────

/**
 * Structured facts about one spot: how much sun it gets, which direction
 * that sun comes from, how sheltered it is.
 *
 * These are properties of the **place**, so they are asked once and
 * reused by every AI suggestion for the area — they map onto the
 * contract's `placement` object (see `areaPlacement`). Free text stays
 * for intent ("cottage feel, low effort"); this is for facts a model
 * can act on.
 *
 * Everything past `setting` is optional: an area with only a name is
 * still a valid area, and a half-filled one simply sends no placement.
 */
export interface AreaConditions {
  /**
   * Per-area, not global — "Balcony" is outdoor while "Living room" is
   * indoor, whatever the user's own conditions say.
   */
  setting: 'indoor' | 'outdoor';
  /** Hours of direct sun, 0–24. Meaningful in both settings. */
  directSunHours?: number;

  // ── Outdoor ──
  /**
   * Which direction the spot's sunlight comes from — the compass point
   * of its brightest light, not necessarily the wall's aspect. A
   * south-facing bed screened by tall trees is lit from the east or
   * west, and that is what the user is asked for.
   */
  sunDirection?: CompassPoint;
  wind?: 'sheltered' | 'normal' | 'windy';
  availableWidthCm?: number;
  availableHeightCm?: number;

  // ── Indoor ──
  windowDistance?: 'windowsill' | 'within_1m' | '1_to_3m' | 'over_3m';
  /** Which way the nearest window faces — indoors, that is the light. */
  windowDirection?: CompassPoint;
}

export interface Area {
  id: string;
  name: string;
  /**
   * Which location this area belongs to.
   *
   * Set when the area was created against a location that already
   * existed. Absent is not an error: an area created before its
   * location was set up resolves by matching its own `setting` against
   * the locations' kinds, which lands a balcony on the garden and a
   * windowsill on the home (see `services/locations`).
   */
  locationId?: string;
  /** Free-text description of conditions (light, temperature, etc.). */
  description: string;
  /** Local URI to a photo of the area, if any. */
  photoUri: string | null;
  /** Structured conditions, when the user has filled them in. */
  conditions?: AreaConditions;
  /** ISO-8601 timestamp. */
  createdAt: string;
  /** ISO-8601 timestamp. */
  updatedAt: string;
}

/** Fields required when creating a new Area (id & timestamps are generated). */
export type CreateAreaInput = Omit<Area, 'id' | 'createdAt' | 'updatedAt'>;
/** Fields that may be updated on an existing Area. */
export type UpdateAreaInput = Partial<Omit<Area, 'id' | 'createdAt' | 'updatedAt'>>;

// ──────────────────────────── Quantity ───────────────────────────

/**
 * Whether a plant record represents a single physical plant or multiple.
 *
 * - 'single'   — one plant (quantity is implicitly 1).
 * - 'multiple' — several plants; an explicit count may or may not be set.
 */
export type QuantityMode = 'single' | 'multiple';

// ──────────────────────────── Plant ──────────────────────────────

/**
 * A watering cadence, in the API's own vocabulary.
 *
 * Exactly one of the two counts is set, matching `patternType` — the
 * same guarantee `WateringSpec` makes, so the two can be compared and
 * merged without normalising first.
 */
export interface CareCadence {
  patternType: 'EVERY_N_DAYS' | 'TIMES_PER_WEEK';
  /** 1–60, set iff `EVERY_N_DAYS`. */
  everyNDays?: number;
  /** 1–7, set iff `TIMES_PER_WEEK`. */
  timesPerWeek?: number;
}

/**
 * The light bands the API uses — outdoor and indoor on one list, since
 * a plant only ever has one of them.
 *
 * `bright_direct` is the sun-through-glass case: a south windowsill, and
 * what a cactus or a citrus actually wants indoors. Without it the
 * indoor scale topped out at `bright_indirect`, which reads as "no
 * direct sun" — the opposite instruction. It runs ahead of the contract:
 * the API does not emit it yet (see `docs/API_ENUM_HANDOFF.md`), so for
 * now it reaches a plant only as a user's own override.
 */
export type LightBand =
  | 'full_sun'
  | 'partial_sun'
  | 'partial_shade'
  | 'full_shade'
  | 'bright_direct'
  | 'bright_indirect'
  | 'medium_light'
  | 'low_light';

/**
 * Care the user set for this specific plant.
 *
 * Structured rather than prose, so it can be scheduled, compared and
 * rendered the same way a fetched profile is. `note` is the one field
 * left free — it exists for what enums genuinely cannot say ("the cat
 * chews it, keep it high"), not as a place to write a cadence.
 */
export interface CareOverrides {
  watering?: CareCadence;
  light?: LightBand;
  note?: string;
}

/**
 * A care profile as it stood when the user accepted this plant.
 *
 * A **record, not a cache**: it never expires, the way `notes` never
 * expires. It documents what the app knew at the time, and is replaced
 * only when the user explicitly refreshes it.
 */
export interface PlantCareSnapshot {
  /** Version of the AI contract that produced `profile`. */
  schemaVersion: 4;
  profile: PlantProfile;
  /** ISO-8601 timestamp of the fetch. */
  fetchedAt: string;
  /**
   * `plantProfileCacheKey` at fetch time. A profile depends on the
   * plant *and the place*, so comparing this against the user's current
   * conditions is what tells us the advice may no longer apply.
   */
  conditionsKey: string;
}

export interface Plant {
  id: string;
  /** User-given or identified name (e.g. "Monstera Deliciosa"). */
  name: string;
  /** Species or variety, kept separate for future structured lookups. */
  species: string;
  /** Current status of the plant. */
  status: PlantStatus;
  /** FK to an Area, or null if unassigned. */
  areaId: string | null;
  /** Free-text notes / conditions. */
  notes: string;

  // ── Quantity ──
  /**
   * Whether this record represents a single plant or multiple plants.
   * Default: 'single'.
   */
  quantityMode: QuantityMode;
  /**
   * Explicit count when quantityMode is 'multiple'.
   * null = "many (unspecified count)".
   * Valid range when set: 2 – MAX_PLANT_QUANTITY (see environment config).
   */
  quantity: number | null;

  // ── Maintenance ──
  /**
   * What the user set themselves, and what wins over the profile.
   *
   * Sparse: only the fields they actually chose. A plant can have
   * overrides with no profile (added by hand), a profile with no
   * overrides (accepted the AI's answer), or both.
   */
  careOverrides?: CareOverrides;

  /** ISO-8601 timestamp — set when a PLANNED plant is marked as planted. */
  plantedAt: string | null;

  // ── AI care data ──
  /**
   * The structured profile behind the prose above, kept verbatim.
   *
   * Absent on manually added plants. Present, it is what makes correct
   * scheduling possible: `winterFactor`, `establishmentWeeks` and
   * `rainfallSufficientWhenEstablished` change *what* to remind about,
   * and none of them survive the trip through prose.
   */
  care?: PlantCareSnapshot;
  /**
   * Botanical identity as the AI resolved it. Lifted out of the profile
   * because it identifies the plant even when no profile was fetched.
   */
  identity?: PlantIdentity;

  // ── Media references ──
  /** Local URIs of photos associated with the plant. */
  photoUris: string[];
  /** Local URIs of voice note recordings. */
  voiceNoteUris: string[];

  /** ISO-8601 timestamp. */
  createdAt: string;
  /** ISO-8601 timestamp. */
  updatedAt: string;
}

/** Fields required when creating a new Plant (id & timestamps are generated). */
export type CreatePlantInput = Omit<Plant, 'id' | 'createdAt' | 'updatedAt'>;
/** Fields that may be updated on an existing Plant. */
export type UpdatePlantInput = Partial<Omit<Plant, 'id' | 'createdAt' | 'updatedAt'>>;

// ──────────────────────────── Reminders ──────────────────────────

export type ReminderCategory =
  | 'pruning'
  | 'fertilizing'
  | 'watering'
  | 'winter_maintenance'
  | 'other';

export type ReminderPatternType = 'EVERY_N_WEEKS' | 'TIMES_PER_WEEK';

export type OccurrenceStatus = 'pending' | 'done' | 'skipped';

/** A reminder belonging to one plant. */
export interface Reminder {
  id: string;
  plant_id: string;
  plant_name: string;
  category: ReminderCategory;
  short_name: string;
  description: string;
  pattern_type: ReminderPatternType;
  every_n_weeks?: number;
  times_per_week?: number;
  /** Format: "MM-DD" e.g. "03-15" */
  start_month_day: string;
  /** Format: "MM-DD" e.g. "10-15" */
  end_month_day: string;
  /** Optional HH:MM; if absent, defaults to 09:00 */
  time_of_day?: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

/** A single scheduled occurrence of a reminder. */
export interface ReminderOccurrence {
  id: string;
  reminder_id: string;
  /** Full ISO date string e.g. "2025-03-25" */
  date: string;
  /** HH:MM */
  time_of_day: string;
  status: OccurrenceStatus;
}

export type CreateReminderInput = Omit<
  Reminder,
  'id' | 'createdAt' | 'updatedAt'
>;
export type UpdateReminderInput = Partial<
  Omit<Reminder, 'id' | 'createdAt' | 'updatedAt'>
>;

// ──────────────────────────── Schema ─────────────────────────────

/**
 * Version of the persisted shape.
 *
 * Bump this whenever the stored model changes. Data written at any
 * other version is dropped on first read — see `storage/schemaVersion`
 * for why that is the right trade until the app ships.
 *
 * 2 — added `Plant.care` / `Plant.identity` and `Area.conditions`.
 * 3 — replaced the prose `watering` / `light` / `otherCare` fields with
 *     structured `Plant.careOverrides`.
 * 4 — conditions moved from one stored value to a list of `Location`s,
 *     and `Area` gained `locationId`.
 * 5 — `Location.name` became `Location.kind` ('garden' | 'home'), with
 *     the describe-it flow's output kept alongside the conditions.
 */
export const SCHEMA_VERSION = 5;
