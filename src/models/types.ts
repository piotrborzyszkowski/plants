/**
 * Domain model types for Plantera Alpha1.
 *
 * Local-only data model for Areas and Plants.
 * Designed to be extensible — free-text maintenance fields can later be
 * replaced with structured enums without rewriting the storage layer.
 */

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
 *  – ATTENTION: watering OR light info is missing (empty string).
 *  – HEALTHY: everything else.
 *
 * When real health signals (sensors, care logs, diagnostics) are
 * available, only this function needs to change.
 */
export function derivePlantHealth(plant: Plant): PlantHealth {
  const missingCareInfo = !plant.watering.trim() || !plant.light.trim();
  if (missingCareInfo) return PlantHealth.ATTENTION;
  return PlantHealth.HEALTHY;
}

// ──────────────────────────── Area ───────────────────────────────

export interface Area {
  id: string;
  name: string;
  /** Free-text description of conditions (light, temperature, etc.). */
  description: string;
  /** Local URI to a photo of the area, if any. */
  photoUri: string | null;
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

  // ── Maintenance fields (free text for Alpha1) ──
  /** Watering info, e.g. "Every 3 days, keep soil moist". */
  watering: string;
  /** Light requirements, e.g. "Bright indirect". */
  light: string;
  /** Any other care notes. */
  otherCare: string;

  /** ISO-8601 timestamp — set when a PLANNED plant is marked as planted. */
  plantedAt: string | null;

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
 * Bump this when the persisted shape changes so a future migration
 * layer can detect stale data and upgrade it.
 */
export const SCHEMA_VERSION = 1;
