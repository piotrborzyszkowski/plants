/**
 * Areas — `/v2/areas`.
 *
 * The owner comes from the bearer token's `sub`, so no request ever
 * carries a user id. There is **no hard delete**: `archiveArea` (a POST,
 * not a DELETE) sets `isArchived` and is the only removal path.
 */

import { getJson, patchJson, postJson } from './httpClient';
import type { CatalogSpeciesItem } from './speciesClient';
import type { PlantItem, PlantStatus } from './plantsClient';

export interface AreaItem {
  areaId: string;
  userId: string;
  name: string;
  description?: string;
  location?: string;
  soilType?: string;
  phMin?: number;
  phMax?: number;
  lightCondition?: string;
  isArchived: boolean;
  /** ISO 8601. */
  createdAt: string;
  updatedAt: string;
}

/** `GET /v2/areas/:areaId?includePlants=true`. */
export interface AreaWithPlants extends AreaItem {
  plants: PlantItem[];
}

/** `name` is the only required field on create. */
export interface CreateAreaInput {
  name: string;
  description?: string;
  location?: string;
  soilType?: string;
  phMin?: number;
  phMax?: number;
  lightCondition?: string;
}

/** Partial update — the server merges what it is sent. */
export type UpdateAreaInput = Partial<CreateAreaInput>;

export interface GetAreaOptions {
  /** Embed the area's plants in the response. */
  includePlants?: boolean;
  /** Only meaningful together with `includePlants`. */
  plantStatus?: PlantStatus;
}

/** Create an area. Resolves to the created record (HTTP 201). */
export function createArea(input: CreateAreaInput): Promise<AreaItem> {
  return postJson<AreaItem>('/v2/areas', input);
}

/** Every area belonging to the signed-in user. */
export function listAreas(): Promise<AreaItem[]> {
  return getJson<AreaItem[]>('/v2/areas');
}

/**
 * One area. With `includePlants` the response carries a `plants` array,
 * so the return type widens to `AreaWithPlants`.
 */
export function getArea(
  areaId: string,
  options: GetAreaOptions & { includePlants: true },
): Promise<AreaWithPlants>;
export function getArea(areaId: string, options?: GetAreaOptions): Promise<AreaItem>;
export function getArea(
  areaId: string,
  options: GetAreaOptions = {},
): Promise<AreaItem | AreaWithPlants> {
  const query: string[] = [];
  if (options.includePlants) query.push('includePlants=true');
  if (options.plantStatus) query.push(`plantStatus=${options.plantStatus}`);
  const suffix = query.length ? `?${query.join('&')}` : '';

  return getJson<AreaItem | AreaWithPlants>(
    `/v2/areas/${encodeURIComponent(areaId)}${suffix}`,
  );
}

/** Partial update. */
export function updateArea(
  areaId: string,
  patch: UpdateAreaInput,
): Promise<AreaItem> {
  return patchJson<AreaItem>(`/v2/areas/${encodeURIComponent(areaId)}`, patch);
}

/** Soft delete — sets `isArchived`. The only removal the API offers. */
export function archiveArea(areaId: string): Promise<AreaItem> {
  return postJson<AreaItem>(
    `/v2/areas/${encodeURIComponent(areaId)}/archive`,
    {},
  );
}

/** Re-exported so callers can type an embedded species without a second import. */
export type { CatalogSpeciesItem };
