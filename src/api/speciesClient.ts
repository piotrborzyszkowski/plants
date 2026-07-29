/**
 * Species catalog — `GET /v2/species`, `GET /v2/species/:speciesId`.
 *
 * Both routes are **unauthenticated**, so the catalog can be browsed
 * before the user has an account, and the data is global and slow-moving
 * enough to cache aggressively on device.
 *
 * ─── ASSUMPTION ───────────────────────────────────────────────────
 * The backend handoff specifies the item shape and the query parameters
 * (`search`, `limit`, `cursor`) but not the envelope the list comes back
 * in. This client expects `{ items, nextCursor }` and also accepts a
 * bare array (what the older service returned), treating it as a single
 * complete page. Confirm the real envelope with the backend team and
 * drop the tolerance once it is pinned down.
 * ──────────────────────────────────────────────────────────────────
 */

import { getJson } from './httpClient';

export interface CatalogSpeciesItem {
  speciesId: string;
  commonName: string;
  scientificName: string;
  shortDescription?: string;
  soilType?: string;
  phMin?: number;
  phMax?: number;
  lightPreference?: string;
  waterNeeds?: string;
  growthRate?: string;
  matureSize?: string;
  tags?: string[];
}

export interface SpeciesPage {
  items: CatalogSpeciesItem[];
  /** Pass to the next `listSpecies` call; `null` on the last page. */
  nextCursor: string | null;
}

export interface ListSpeciesParams {
  /** Free-text filter over the catalog. */
  search?: string;
  /** Server default 20, maximum 100. */
  limit?: number;
  /** `nextCursor` from the previous page. */
  cursor?: string | null;
}

/** Server-side ceiling; asking for more is rejected. */
export const SPECIES_PAGE_LIMIT_MAX = 100;

function buildQuery(params: ListSpeciesParams): string {
  const query: string[] = [];
  if (params.search?.trim()) {
    query.push(`search=${encodeURIComponent(params.search.trim())}`);
  }
  if (params.limit !== undefined) {
    const limit = Math.min(Math.max(1, Math.trunc(params.limit)), SPECIES_PAGE_LIMIT_MAX);
    query.push(`limit=${limit}`);
  }
  if (params.cursor) {
    query.push(`cursor=${encodeURIComponent(params.cursor)}`);
  }
  return query.length ? `?${query.join('&')}` : '';
}

type ListSpeciesResponse =
  | CatalogSpeciesItem[]
  | { items?: CatalogSpeciesItem[]; nextCursor?: string | null };

function toPage(response: ListSpeciesResponse): SpeciesPage {
  if (Array.isArray(response)) {
    return { items: response, nextCursor: null };
  }
  return {
    items: response.items ?? [],
    nextCursor: response.nextCursor ?? null,
  };
}

/** One page of the catalog. */
export async function listSpecies(
  params: ListSpeciesParams = {},
): Promise<SpeciesPage> {
  const response = await getJson<ListSpeciesResponse>(
    `/v2/species${buildQuery(params)}`,
    { skipAuth: true },
  );
  return toPage(response);
}

/** A single species. Rejects with `ApiError(404)` when unknown. */
export function getSpecies(speciesId: string): Promise<CatalogSpeciesItem> {
  return getJson<CatalogSpeciesItem>(
    `/v2/species/${encodeURIComponent(speciesId)}`,
    { skipAuth: true },
  );
}
