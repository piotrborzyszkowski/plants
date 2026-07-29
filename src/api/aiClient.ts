/**
 * Typed client for the Plantera AI endpoints — contract v4
 * (`docs/AI_API.md`).
 *
 * - F1 `identifyPlant`         → POST /v2/ai/identify      (lean, scored by certainty)
 * - F2 `suggestPlantsForArea`  → POST /v2/ai/suggest       (lean, scored by match)
 * - F4 `getPlantProfile`       → POST /v2/ai/plant-profile (full care for one plant)
 * - F5 `interpretLocation`     → POST /v2/ai/interpret-location (free text → conditions)
 * - F3 `generateCarePlan`      → POST /v2/ai/care-plan     (reminder schedule)
 *
 * The list endpoints are deliberately lean; call `getPlantProfile` for
 * the one plant the user picked. See `aiTypes.ts` and §1 of the contract.
 *
 * All five share one per-user daily quota (default 20/day); exceeding it
 * raises `ApiError` with `isQuotaExceeded`. Validation failures (400) do
 * not consume quota.
 *
 * An empty candidate list is **not** an error: `outcome` explains why
 * and `guidance` says what would help, both under HTTP 200.
 */

import { apiConfig } from './config';
import { postJson } from './httpClient';
import type { PhotoMediaType } from './photo';
import type {
  CandidateSummary,
  IdentifyResponse,
  InterpretAnswer,
  InterpretLocationResponse,
  InterpretScope,
  LocalConditions,
  PlantProfile,
  PlantProfileResponse,
  SuggestConstraints,
  SuggestPlacement,
  SuggestResponse,
} from './aiTypes';
import type {
  Area,
  CreateReminderInput,
  Plant,
  Reminder,
  ReminderCategory,
  ReminderPatternType,
} from '../models';

interface PhotoFields {
  /** Raw base64, no `data:` prefix. Max 10 MB encoded. */
  photoBase64?: string;
  /** Required whenever `photoBase64` is present. */
  mediaType?: PhotoMediaType;
}

/** Context every endpoint accepts. */
interface SharedRequestFields {
  conditions?: LocalConditions;
  /** Legacy free text, appended to the prompt verbatim. */
  climateContext?: string;
  locale?: string;
}

// ── F1: identify ───────────────────────────────────────────────────

export interface IdentifyPlantRequest extends PhotoFields, SharedRequestFields {
  textNote?: string;
  voiceTranscript?: string;
  areaName?: string;
  areaDescription?: string;
}

/**
 * Identify a plant the user has from a photo and/or description.
 * At least one of `photoBase64`, `textNote`, `voiceTranscript` is required.
 *
 * Check `outcome` before `candidates`: `uncertain` and
 * `no_plant_detected` are successful responses with an empty list and a
 * `guidance` string to show.
 */
export function identifyPlant(
  request: IdentifyPlantRequest,
): Promise<IdentifyResponse> {
  return postJson<IdentifyResponse>(
    '/v2/ai/identify',
    { locale: apiConfig.locale, ...request },
    { timeoutMs: apiConfig.aiTimeoutMs },
  );
}

// ── F2: suggest ────────────────────────────────────────────────────

export interface SuggestPlantsRequest extends PhotoFields, SharedRequestFields {
  /**
   * No `areaName` / `areaDescription`: the endpoint no longer accepts
   * them. What the spot *is* now travels as `placement` (structured)
   * and a photo of the place; what the user *wants* travels as
   * `textNote`.
   */
  /** Avoids recommending what is already there. */
  existingPlants?: string[];
  textNote?: string;
  voiceTranscript?: string;
  placement?: SuggestPlacement;
  constraints?: SuggestConstraints;
}

/**
 * Recommend plants for a spot the user wants to fill. All fields are
 * optional; a photo here shows the AREA, not a plant.
 *
 * Hard constraints are enforced server-side after the model responds, so
 * the list can be shorter than requested or empty — `outcome:
 * 'no_matches'` with `guidance` naming the blocking requirement.
 */
export function suggestPlantsForArea(
  request: SuggestPlantsRequest,
): Promise<SuggestResponse> {
  return postJson<SuggestResponse>(
    '/v2/ai/suggest',
    { locale: apiConfig.locale, ...request },
    { timeoutMs: apiConfig.aiTimeoutMs },
  );
}

// ── F4: plant profile ──────────────────────────────────────────────

export interface PlantProfileRequest extends SharedRequestFields {
  /**
   * Strongly preferred, and the cache key. Pass it straight from the
   * candidate's `identity` — a common name alone can resolve to a
   * different plant than the user picked.
   */
  botanicalName?: string;
  commonName?: string;
  cultivar?: string;
  placement?: SuggestPlacement;
}

/**
 * Full care data for one plant in one location. Called when the user
 * taps a card or commits to adding it.
 *
 * At least one of `botanicalName` / `commonName` is required.
 */
export function getPlantProfile(
  request: PlantProfileRequest,
): Promise<PlantProfileResponse> {
  return postJson<PlantProfileResponse>(
    '/v2/ai/plant-profile',
    { locale: apiConfig.locale, ...request },
    { timeoutMs: apiConfig.aiTimeoutMs },
  );
}

/**
 * A placement as a short, stable cache-key fragment.
 *
 * Only the fields that change the *advice* — how much sun and from
 * which side, or how far from a window. Available space and wind do not
 * alter how a plant is watered or pruned.
 */
function placementSignature(placement?: SuggestPlacement): string {
  if (placement?.outdoor) {
    const { directSunHours, sunDirection } = placement.outdoor;
    return `o${directSunHours}${sunDirection ? sunDirection.toLowerCase() : ''}`;
  }
  if (placement?.indoor) {
    const { directSunHours, windowDistance } = placement.indoor;
    return `i${directSunHours}${windowDistance}`;
  }
  return 'any';
}

/**
 * Cache key for a profile.
 *
 * A profile depends on the plant and the place — never on the user — so
 * caching on it is both correct and a large saving against the shared
 * daily quota.
 *
 * The placement is part of the key because a profile fetched *with* one
 * is more specific than one fetched without: two spots in the same
 * garden would otherwise share an answer that differs between them. A
 * miss after an area gains its sun hours is the right outcome, not
 * waste.
 */
export function plantProfileCacheKey(
  botanicalName: string,
  conditions?: LocalConditions,
  placement?: SuggestPlacement,
): string {
  const setting = conditions?.setting ?? 'unknown';
  const zone = conditions?.outdoor?.climateZone.zone ?? 'none';
  return [
    botanicalName.trim().toLowerCase(),
    setting,
    zone.toLowerCase(),
    placementSignature(placement),
  ].join('|');
}

// ── F5: interpret location ─────────────────────────────────────────

export interface InterpretLocationRequest {
  /** Free text, max 2000 chars. Required. */
  description: string;
  scope: InterpretScope;
  /** A hint only — the model may override it from the description. */
  setting?: 'indoor' | 'outdoor';
  /** For `scope: 'area'`: the baseline the description differs from. */
  generalConditions?: LocalConditions;
  /**
   * Answers to a previous round's questions. The call is **stateless**,
   * so the original `description` must be sent again alongside them.
   * Max 6 entries, 500 characters each.
   */
  answers?: InterpretAnswer[];
  locale?: string;
}

/**
 * Turn a free-text description of a home, garden or spot into the
 * structured objects the other endpoints consume.
 *
 * This is how `conditions` gets collected without a form — which is the
 * onboarding nobody finishes. A `resolved` result has already been run
 * through the same validator the other endpoints apply, so it can be
 * passed straight through.
 */
export function interpretLocation(
  request: InterpretLocationRequest,
): Promise<InterpretLocationResponse> {
  return postJson<InterpretLocationResponse>(
    '/v2/ai/interpret-location',
    { locale: apiConfig.locale, ...request },
    { timeoutMs: apiConfig.aiTimeoutMs },
  );
}

// ── F3: care plan ──────────────────────────────────────────────────

export interface CarePlanRequest extends SharedRequestFields {
  /**
   * The plant object — **include the v4 profile**. The prompt treats a
   * supplied `watering` block as authoritative and reads
   * `pruning.seasons`, `establishmentWeeks`,
   * `rainfallSufficientWhenEstablished` and `hardiness` to place
   * reminders in the right windows. Without it the reminder the user was
   * shown may not match the one they get.
   */
  plant: Plant | PlantProfile | Record<string, unknown>;
  area?: Area | Record<string, unknown> | null;
  /** Lets the model avoid duplicating what already exists. */
  existingReminders?: Reminder[] | Record<string, unknown>[];
}

/**
 * One reminder from a generated care plan. The server guarantees the
 * cadence fields are already clamped (`every_n_weeks >= 1`,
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

/** Note: no `schemaVersion` — this response was unchanged in v4. */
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

// ── Card helpers ───────────────────────────────────────────────────

export type CandidateBand =
  | { kind: 'certainty'; band: 'very_high' | 'high' | 'medium'; score: number }
  | { kind: 'match'; band: 'excellent' | 'good' | 'fair'; score: number };

/**
 * The score band to show, whichever endpoint produced the candidate.
 *
 * Exactly one of `certainty`/`match` is ever non-null, and bands are
 * derived server-side from the score, so a label can never contradict
 * its number — which is why the client no longer bands anything itself.
 */
export function candidateBand(
  candidate: Pick<CandidateSummary, 'certainty' | 'match'>,
): CandidateBand | null {
  if (candidate.certainty) {
    return {
      kind: 'certainty',
      band: candidate.certainty.band,
      score: candidate.certainty.score,
    };
  }
  if (candidate.match) {
    return { kind: 'match', band: candidate.match.band, score: candidate.match.score };
  }
  return null;
}

/**
 * Whether "pet-safe" can honestly be shown.
 *
 * Hard filters never drop a candidate whose value is *unknown*, so a
 * promise made on screen has to be re-checked here rather than assumed
 * from the request that was sent (§5.3).
 */
export function isPetSafe(candidate: Pick<CandidateSummary, 'safety'>): boolean {
  return !candidate.safety.toxicToCats && !candidate.safety.toxicToDogs;
}

/**
 * Whether "survives winter here" can honestly be shown. `hardiness:
 * null` means unknown, never "not hardy".
 */
export function isWinterHardy(
  candidate: Pick<CandidateSummary, 'hardiness'>,
): boolean {
  return candidate.hardiness?.survivesWinterOutdoors === true;
}

/** Human-readable mature size, honouring unbounded spread. */
export function describeSize(size: CandidateSummary['size']): string {
  const height = `${size.matureHeightCm.min}–${size.matureHeightCm.max} cm tall`;
  const spread = size.spreadIndefinite
    ? 'spreads indefinitely'
    : `${size.matureSpreadCm.min}–${size.matureSpreadCm.max} cm wide`;
  return `${height}, ${spread}`;
}

/** The sun requirement to show, from whichever scale the server filled. */
export function describeSun(sun: CandidateSummary['sun']): string | null {
  const label = sun.outdoor ?? sun.indoor;
  return label ? label.replace(/_/g, ' ') : null;
}
