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

// ──────────────────────────── Schema ─────────────────────────────

/**
 * Bump this when the persisted shape changes so a future migration
 * layer can detect stale data and upgrade it.
 */
export const SCHEMA_VERSION = 1;

