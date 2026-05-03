/**
 * Plants API service — maps between local models and the v2 REST API.
 *
 * Field mapping notes (local ↔ API):
 *   plant.name        ↔  nickname          (API uses "nickname")
 *   plant.status      ↔  status            ("PLANNED"→"planned", "EXISTING"→"planted")
 *   plant.watering    →  stored in notes   (API has no free-text care fields; these come
 *   plant.light           from the species catalog via GET /v2/species/:speciesId)
 *   plant.otherCare
 *
 * The local storage layer remains the source of truth; these calls are
 * best-effort sync. If any API call fails, the caller falls back to local.
 *
 * Missing endpoints to request from the backend team:
 *   - PATCH /v2/areas/:areaId/photo    — upload area photo (currently local-only)
 *   - DELETE /v2/plants/:plantId       — hard delete (only soft-archive exists)
 *   - DELETE /v2/areas/:areaId         — hard delete
 *   - GET /v2/reminders/upcoming       — replaces local occurrence generation
 *   - POST /v2/reminders               — create reminder (chores API has /v1/chores)
 *   - PATCH /v2/reminders/:id/done|skip|snooze
 */
import { apiClient } from './apiClient';
import type { Plant, Area, PlantStatus } from '../models';
import { PlantStatus as LocalPlantStatus } from '../models';

// ── Type helpers ──────────────────────────────────────────────────

interface ApiArea {
  areaId: string;
  name: string;
  description?: string;
  location?: string;
  soilType?: string;
  lightCondition?: string;
  createdAt: string;
  updatedAt: string;
}

interface ApiPlant {
  plantId: string;
  nickname: string;
  status: 'planned' | 'planted' | 'removed';
  areaId?: string;
  speciesId?: string;
  notes?: string;
  plantedAt?: string;
  createdAt: string;
  updatedAt: string;
}

interface ApiSpecies {
  speciesId: string;
  commonName: string;
  scientificName: string;
  shortDescription?: string;
  soilType?: string;
  lightPreference?: string;
  waterNeeds?: string;
  growthRate?: string;
  matureSize?: string;
  phMin?: number;
  phMax?: number;
  tags?: string[];
}

// ── Converters ────────────────────────────────────────────────────

function apiAreaToLocal(a: ApiArea): Partial<Area> {
  return {
    name: a.name,
    description: a.description ?? '',
  };
}

function apiStatusToLocal(s: string): PlantStatus {
  return s === 'planted' ? LocalPlantStatus.EXISTING : LocalPlantStatus.PLANNED;
}

function localStatusToApi(s: PlantStatus): 'planned' | 'planted' {
  return s === LocalPlantStatus.EXISTING ? 'planted' : 'planned';
}

// ── Areas ─────────────────────────────────────────────────────────

export async function fetchAreas(): Promise<ApiArea[]> {
  return apiClient.get<ApiArea[]>('/v2/areas');
}

export async function createAreaOnApi(name: string, description: string): Promise<ApiArea> {
  return apiClient.post<ApiArea>('/v2/areas', { name, description });
}

export async function updateAreaOnApi(
  areaId: string,
  changes: { name?: string; description?: string },
): Promise<ApiArea> {
  return apiClient.patch<ApiArea>(`/v2/areas/${areaId}`, changes);
}

export async function archiveAreaOnApi(areaId: string): Promise<void> {
  await apiClient.post(`/v2/areas/${areaId}/archive`);
}

// ── Plants ────────────────────────────────────────────────────────

export async function fetchPlants(status?: 'planned' | 'planted' | 'removed'): Promise<ApiPlant[]> {
  const q = status ? `?status=${status}` : '';
  return apiClient.get<ApiPlant[]>(`/v2/plants${q}`);
}

export async function createPlantOnApi(plant: {
  nickname: string;
  areaId?: string | null;
  speciesId?: string;
  notes?: string;
  status?: 'planned' | 'planted';
}): Promise<ApiPlant> {
  return apiClient.post<ApiPlant>('/v2/plants', plant);
}

export async function updatePlantOnApi(
  plantId: string,
  changes: { nickname?: string; areaId?: string | null; notes?: string },
): Promise<ApiPlant> {
  return apiClient.patch<ApiPlant>(`/v2/plants/${plantId}`, changes);
}

export async function markPlantedOnApi(plantId: string): Promise<ApiPlant> {
  return apiClient.post<ApiPlant>(`/v2/plants/${plantId}/mark-planted`);
}

// ── Species catalog (public, no auth required) ────────────────────

export async function searchSpecies(query: string, limit = 20): Promise<ApiSpecies[]> {
  const params = new URLSearchParams({ search: query, limit: String(limit) });
  const res = await apiClient.get<{ items: ApiSpecies[]; cursor?: string }>(
    `/v2/species?${params}`,
  );
  return res.items ?? [];
}

export async function fetchSpeciesById(speciesId: string): Promise<ApiSpecies | null> {
  try {
    return await apiClient.get<ApiSpecies>(`/v2/species/${speciesId}`);
  } catch {
    return null;
  }
}

/**
 * Convert species API data to plant maintenance defaults.
 * These populate watering / light / otherCare on the plant form (Task 2).
 */
export function speciestoPlantDefaults(species: ApiSpecies): {
  watering: string;
  light: string;
  otherCare: string;
  species: string;
} {
  const parts: string[] = [];
  if (species.soilType) parts.push(`Soil: ${species.soilType}`);
  if (species.growthRate) parts.push(`Growth: ${species.growthRate}`);
  if (species.matureSize) parts.push(`Size: ${species.matureSize}`);
  if (species.phMin != null && species.phMax != null) {
    parts.push(`pH ${species.phMin}–${species.phMax}`);
  }

  return {
    watering: species.waterNeeds ?? '',
    light: species.lightPreference ?? '',
    otherCare: parts.join(' · '),
    species: species.scientificName ?? species.commonName,
  };
}
