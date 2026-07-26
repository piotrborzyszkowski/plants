/**
 * Typed client for the Plantera AI endpoints (docs/AI_API.md contract):
 *
 * - F1 `identifyPlant`         → POST /v2/ai/identify
 * - F2 `suggestPlantsForArea`  → POST /v2/ai/suggest
 * - F3 `generateCarePlan`      → POST /v2/ai/care-plan
 *
 * Field names and enum values in the responses match the app's domain
 * models (`PlantAISuggestion`, `CreateReminderInput`) exactly, so results
 * drop into the app with no translation.
 *
 * All three endpoints share one per-user daily quota (default 20
 * calls/day); exceeding it raises `ApiError` with `isQuotaExceeded`.
 */

import { apiConfig } from './config';
import { postJson } from './httpClient';
import type { PhotoMediaType } from './photo';
import type {
  Area,
  CreateReminderInput,
  Plant,
  Reminder,
  ReminderCategory,
  ReminderPatternType,
} from '../models';

// ── Shared shapes ──────────────────────────────────────────────────

export type AiDifficulty = 'Easy' | 'Moderate' | 'Hard';

/**
 * One ranked candidate from identify/suggest. For identify, `matchScore`
 * is identification confidence; for suggest, suitability for the area.
 * The server clamps it to an integer 0–100 and sorts candidates best-first.
 */
export interface AiPlantSuggestion {
  name: string;
  species: string;
  matchScore: number;
  notes: string;
  watering: string;
  light: string;
  otherCare: string;
  difficulty: AiDifficulty;
  heightRange: string;
  soilType: string;
  phMin: number;
  phMax: number;
  phDescriptor: string;
}

export interface AiCandidatesResponse {
  candidates: AiPlantSuggestion[];
}

interface PhotoFields {
  /** Raw base64, no `data:` prefix. Max 10 MB encoded. */
  photoBase64?: string;
  /** Required whenever `photoBase64` is present. */
  mediaType?: PhotoMediaType;
}

// ── F1: identify ───────────────────────────────────────────────────

export interface IdentifyPlantRequest extends PhotoFields {
  textNote?: string;
  voiceTranscript?: string;
  areaName?: string;
  areaDescription?: string;
  climateContext?: string;
  locale?: string;
}

/**
 * Identify a plant the user has from a photo and/or description.
 * At least one of `photoBase64`, `textNote`, `voiceTranscript` is required.
 */
export function identifyPlant(
  request: IdentifyPlantRequest,
): Promise<AiCandidatesResponse> {
  return postJson<AiCandidatesResponse>(
    '/v2/ai/identify',
    { locale: apiConfig.locale, ...request },
    { timeoutMs: apiConfig.aiTimeoutMs },
  );
}

// ── F2: suggest ────────────────────────────────────────────────────

export interface SuggestPlantsRequest extends PhotoFields {
  areaName?: string;
  areaDescription?: string;
  existingPlants?: string[];
  textNote?: string;
  voiceTranscript?: string;
  climateContext?: string;
  locale?: string;
}

/**
 * Recommend plants that would thrive in an area and match the user's
 * wishes. All fields optional; a photo here shows the AREA, not a plant.
 */
export function suggestPlantsForArea(
  request: SuggestPlantsRequest,
): Promise<AiCandidatesResponse> {
  return postJson<AiCandidatesResponse>(
    '/v2/ai/suggest',
    { locale: apiConfig.locale, ...request },
    { timeoutMs: apiConfig.aiTimeoutMs },
  );
}

// ── F3: care plan ──────────────────────────────────────────────────

export interface CarePlanRequest {
  /** The full local plant object — richer objects give better plans. */
  plant: Plant | Record<string, unknown>;
  area?: Area | Record<string, unknown> | null;
  /** Used by the model to avoid duplicating existing reminders. */
  existingReminders?: Reminder[] | Record<string, unknown>[];
  climateContext?: string;
  locale?: string;
}

/**
 * One reminder from a generated care plan. The server guarantees the
 * cadence fields are already clamped/valid (`every_n_weeks >= 1`,
 * `times_per_week` 1–7, unused field `null`, `time_of_day` valid "HH:MM").
 */
export interface CarePlanReminder {
  category: ReminderCategory;
  /** Imperative, <= 30 chars. */
  short_name: string;
  description: string;
  pattern_type: ReminderPatternType;
  every_n_weeks: number | null;
  times_per_week: number | null;
  /** "MM-DD"; the window may wrap year-end. */
  start_month_day: string;
  end_month_day: string;
  /** "HH:MM" 24h. */
  time_of_day: string;
}

export interface CarePlanResponse {
  /** 2–4 sentences — show to the user before they accept the plan. */
  plan_summary: string;
  reminders: CarePlanReminder[];
}

/**
 * Turn one plant (+ its area + climate) into a ready-to-insert reminder
 * schedule.
 */
export function generateCarePlan(
  request: CarePlanRequest,
): Promise<CarePlanResponse> {
  return postJson<CarePlanResponse>(
    '/v2/ai/care-plan',
    { locale: apiConfig.locale, ...request },
    { timeoutMs: apiConfig.aiTimeoutMs },
  );
}

/**
 * Map an API care-plan reminder onto the app's `CreateReminderInput`
 * (injecting the plant id/name, as the contract specifies).
 */
export function carePlanReminderToInput(
  reminder: CarePlanReminder,
  plant: Pick<Plant, 'id' | 'name'>,
): CreateReminderInput {
  return {
    plant_id: plant.id,
    plant_name: plant.name,
    category: reminder.category,
    short_name: reminder.short_name,
    description: reminder.description,
    pattern_type: reminder.pattern_type,
    every_n_weeks: reminder.every_n_weeks ?? undefined,
    times_per_week: reminder.times_per_week ?? undefined,
    start_month_day: reminder.start_month_day,
    end_month_day: reminder.end_month_day,
    time_of_day: reminder.time_of_day,
    active: true,
  };
}
