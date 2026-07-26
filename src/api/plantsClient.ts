/**
 * Plants — `/v2/plants`.
 *
 * Two contract details worth holding on to:
 *
 * - **List and detail return different shapes.** `GET /v2/plants` gives
 *   `PlantItem[]`, but `GET /v2/plants/:plantId` gives
 *   `{ plant, species }` with `species: null` when the plant has no
 *   species set. They are modelled as separate types on purpose.
 * - **`markPlanted` is idempotent** when the plant is already `planted`,
 *   but rejects a `removed` plant with 400.
 */

import { getJson, patchJson, postJson } from './httpClient';
import type { CatalogSpeciesItem } from './speciesClient';

export type PlantStatus = 'planned' | 'planted' | 'removed';

/**
 * Server-owned per-plant state. The handoff does not specify its shape,
 * so it is deliberately left opaque rather than guessed at — narrow it
 * once the backend documents it.
 */
export type PlantState = Record<string, unknown>;

export interface PlantItem {
  plantId: string;
  userId: string;
  areaId?: string;
  nickname: string;
  speciesId?: string;
  notes?: string;
  /** Defaults to `planned` on create. */
  status: PlantStatus;
  isArchived: boolean;
  state?: PlantState;
  /** ISO 8601. */
  plantedAt?: string;
  createdAt: string;
  updatedAt: string;
}

/** `GET /v2/plants/:plantId` — note the envelope. */
export interface PlantDetail {
  plant: PlantItem;
  /** `null` when the plant has no `speciesId`. */
  species: CatalogSpeciesItem | null;
}

/** `nickname` is the only required field on create. */
export interface CreatePlantInput {
  nickname: string;
  /** Must already exist and belong to the user, or the server answers 400. */
  areaId?: string;
  /** Same ownership rule as `areaId`. */
  speciesId?: string;
  notes?: string;
  status?: PlantStatus;
}

/** Partial update — the server merges what it is sent. */
export type UpdatePlantInput = Partial<CreatePlantInput>;

/** Create a plant. Resolves to the created record (HTTP 201). */
export function createPlant(input: CreatePlantInput): Promise<PlantItem> {
  return postJson<PlantItem>('/v2/plants', input);
}

/** Every plant belonging to the signed-in user, optionally by status. */
export function listPlants(options: { status?: PlantStatus } = {}): Promise<PlantItem[]> {
  const suffix = options.status ? `?status=${options.status}` : '';
  return getJson<PlantItem[]>(`/v2/plants${suffix}`);
}

/** One plant plus its species — note this returns the `{ plant, species }` envelope. */
export function getPlant(plantId: string): Promise<PlantDetail> {
  return getJson<PlantDetail>(`/v2/plants/${encodeURIComponent(plantId)}`);
}

/** Partial update. */
export function updatePlant(
  plantId: string,
  patch: UpdatePlantInput,
): Promise<PlantItem> {
  return patchJson<PlantItem>(`/v2/plants/${encodeURIComponent(plantId)}`, patch);
}

/**
 * Move a plant to `planted`. Idempotent when it already is; rejects with
 * `ApiError(400)` when the plant has been removed.
 */
export function markPlanted(plantId: string): Promise<PlantItem> {
  return postJson<PlantItem>(
    `/v2/plants/${encodeURIComponent(plantId)}/mark-planted`,
    {},
  );
}
