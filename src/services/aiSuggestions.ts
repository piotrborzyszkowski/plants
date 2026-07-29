/**
 * AI plant candidates — identification ("have" mode) and recommendations
 * ("want" mode), against contract v4.
 *
 * Two backends, selected by `environment.features.aiAnalysis`:
 * - **off** (Alpha1 default): on-device dummy data, no network calls;
 * - **on**: the Plants AI API — "have" calls POST /v2/ai/identify,
 *   "want" calls POST /v2/ai/suggest.
 *
 * ── The two-phase shape ───────────────────────────────────────────
 * These endpoints return *lean* candidates: what a card draws and what a
 * filter needs. Watering cadence, pruning, flowering and container
 * sizing are not here — they come from `plantProfile.ts`, fetched for
 * the one plant the user picks. Asking for a profile per card would burn
 * the shared daily quota on data nobody reads.
 *
 * An empty list is a normal outcome, not a failure: `outcome` says why
 * and `guidance` says what would help, both under HTTP 200.
 */

import { environment } from '../config';
import { identifyPlant, photoUriToPayload, suggestPlantsForArea } from '../api';
import type {
  CandidateSummary,
  IdentifyOutcome,
  LocalConditions,
  PhotoPayload,
  SuggestConstraints,
  SuggestOutcome,
} from '../api';
import { getAreaById } from '../storage/areaRepository';
import { getPlantsByAreaId } from '../storage/plantRepository';
import type { AreaConditions } from '../models';
import { areaToPlacement, settingsConflict } from './areaPlacement';
import { conditionsForArea } from './locations';
import type { CaptureData } from '../navigation/types';

/** What either list endpoint produced, in one shape the UI can switch on. */
export interface CandidateResult {
  candidates: CandidateSummary[];
  /**
   * `identified` / `ok` mean the list is populated. Everything else is a
   * successful call with an empty list — render `guidance`, not an error.
   */
  outcome: IdentifyOutcome | SuggestOutcome;
  /** What would help, when the list is empty. */
  guidance: string | null;
}

/** True when `outcome` means "nothing to show, and here is why". */
export function isEmptyOutcome(outcome: CandidateResult['outcome']): boolean {
  return outcome !== 'identified' && outcome !== 'ok';
}

// ── Simulated network delay (dummy backend only) ──────────────────

const SIMULATED_DELAY_MS = 600;

// ── Dummy data (Alpha1, v4-shaped) ────────────────────────────────

/**
 * Shaped exactly like a real response so local-only builds exercise the
 * same rendering paths — including the null-heavy cases that are easiest
 * to get wrong: `hardiness: null` on an indoor plant, and `certainty`
 * versus `match` depending on which endpoint answered.
 */
function dummyCandidate(overrides: Partial<CandidateSummary> = {}): CandidateSummary {
  return {
    identity: {
      commonName: 'Monstera',
      alsoKnownAs: ['Swiss cheese plant'],
      botanicalName: 'Monstera deliciosa',
      genus: 'Monstera',
      family: 'Araceae',
      cultivar: null,
    },
    certainty: null,
    match: null,
    headline: 'Big glossy leaves that split as the plant matures.',
    difficulty: 'Easy',
    plantType: 'climber',
    lifecycle: 'perennial',
    foliageRetention: 'evergreen',
    growthRate: 'moderate',
    spreadHabit: 'clumping',
    size: {
      matureHeightCm: { min: 100, max: 300 },
      matureSpreadCm: { min: 80, max: 200 },
      spreadIndefinite: false,
      yearsToMature: 5,
      supportRequired: true,
      plantingSpacingCm: null,
    },
    sun: {
      outdoor: null,
      indoor: 'bright_indirect',
      minDirectHours: 0,
      maxDirectHours: 2,
      toleratesMiddaySun: false,
      note: null,
    },
    soil: {
      texturesTolerated: ['loam', 'peaty'],
      drainageTolerated: ['free_draining', 'average'],
      phTolerated: ['acidic', 'neutral'],
      phPreferred: 'neutral',
    },
    wateringNeed: 'moderate',
    safety: {
      toxicToCats: true,
      toxicToDogs: true,
      toxicToHumans: true,
      thorny: false,
      notes: 'Sap irritates mouth and skin if chewed.',
    },
    // Indoor: hardiness does not apply. Null means unknown, and the UI
    // must show nothing rather than "not hardy".
    hardiness: null,
    potSuitable: true,
    disambiguation: null,
    ...overrides,
  };
}

const DUMMY_IDENTIFY: CandidateSummary[] = [
  dummyCandidate({
    certainty: { score: 92, band: 'very_high' },
    disambiguation: 'A close-up of a mature leaf would confirm the splitting.',
  }),
  dummyCandidate({
    identity: {
      commonName: 'Philodendron Birkin',
      alsoKnownAs: [],
      botanicalName: 'Philodendron hybrid',
      genus: 'Philodendron',
      family: 'Araceae',
      cultivar: "'Birkin'",
    },
    certainty: { score: 71, band: 'high' },
    headline: 'Compact aroid with fine white pinstripes on every leaf.',
    size: {
      matureHeightCm: { min: 30, max: 60 },
      matureSpreadCm: { min: 30, max: 50 },
      spreadIndefinite: false,
      yearsToMature: 3,
      supportRequired: false,
      plantingSpacingCm: null,
    },
  }),
];

const DUMMY_SUGGEST: CandidateSummary[] = [
  dummyCandidate({
    identity: {
      commonName: 'Lavender',
      alsoKnownAs: ['English lavender'],
      botanicalName: 'Lavandula angustifolia',
      genus: 'Lavandula',
      family: 'Lamiaceae',
      cultivar: "'Hidcote'",
    },
    match: { score: 88, band: 'excellent' },
    headline: 'Aromatic silver foliage with purple spikes all summer.',
    plantType: 'shrub',
    sun: {
      outdoor: 'full_sun',
      indoor: null,
      minDirectHours: 6,
      maxDirectHours: null,
      toleratesMiddaySun: true,
      note: 'Needs 6 h+ for good flowering.',
    },
    soil: {
      texturesTolerated: ['chalky', 'sandy', 'loam'],
      drainageTolerated: ['free_draining'],
      phTolerated: ['neutral', 'alkaline'],
      phPreferred: 'alkaline',
    },
    wateringNeed: 'low',
    safety: {
      toxicToCats: false,
      toxicToDogs: false,
      toxicToHumans: false,
      thorny: false,
      notes: null,
    },
    hardiness: { survivesWinterOutdoors: true, hardyToZone: '5a', borderline: false },
    size: {
      matureHeightCm: { min: 40, max: 60 },
      matureSpreadCm: { min: 40, max: 60 },
      spreadIndefinite: false,
      yearsToMature: 3,
      supportRequired: false,
      plantingSpacingCm: 45,
    },
  }),
  dummyCandidate({
    identity: {
      commonName: 'Ice plant',
      // The de-duplication case: three regional names, one card.
      alsoKnownAs: ['Pigface', 'Noon flower'],
      botanicalName: 'Delosperma cooperi',
      genus: 'Delosperma',
      family: 'Aizoaceae',
      cultivar: null,
    },
    match: { score: 64, band: 'good' },
    headline: 'Mat-forming succulent smothered in magenta daisies.',
    plantType: 'succulent',
    growthRate: 'fast',
    spreadHabit: 'spreading',
    wateringNeed: 'low',
    sun: {
      outdoor: 'full_sun',
      indoor: null,
      minDirectHours: 6,
      maxDirectHours: null,
      toleratesMiddaySun: true,
      note: null,
    },
    safety: {
      toxicToCats: false,
      toxicToDogs: false,
      toxicToHumans: false,
      thorny: false,
      notes: null,
    },
    // Borderline always arrives with cover advice in the profile.
    hardiness: { survivesWinterOutdoors: true, hardyToZone: '6a', borderline: true },
    size: {
      matureHeightCm: { min: 10, max: 15 },
      matureSpreadCm: { min: 45, max: 90 },
      // Unbounded: the UI must say "spreads indefinitely", not a number.
      spreadIndefinite: true,
      yearsToMature: 2,
      supportRequired: false,
      plantingSpacingCm: 40,
    },
  }),
];

function dummyResult(mode: CaptureData['mode']): CandidateResult {
  const isWant = mode === 'want';
  return {
    candidates: (isWant ? DUMMY_SUGGEST : DUMMY_IDENTIFY).map((c) => ({ ...c })),
    outcome: isWant ? 'ok' : 'identified',
    guidance: null,
  };
}

// ── Real backend ───────────────────────────────────────────────────

/** Build the shared request context (photo, area, notes) from capture data. */
async function buildRequestContext(captureData: CaptureData): Promise<{
  photo: PhotoPayload | null;
  areaName?: string;
  areaDescription?: string;
  areaConditions?: AreaConditions | null;
  /** The climate of the location this area belongs to. */
  locationConditions?: LocalConditions | null;
  textNote?: string;
}> {
  let areaName: string | undefined;
  let areaDescription: string | undefined;
  let areaConditions: AreaConditions | null = null;
  let areaPhotoUri: string | null = null;
  let locationConditions: LocalConditions | null = null;
  if (captureData.targetAreaId) {
    const area = await getAreaById(captureData.targetAreaId);
    if (area) {
      areaName = area.name;
      areaDescription = area.description || undefined;
      areaConditions = area.conditions ?? null;
      areaPhotoUri = area.photoUri;
      // An allotment bed must be judged against the allotment's zone,
      // not the home's — otherwise every hardiness verdict for it is
      // wrong. With one location this resolves to the same value.
      locationConditions = await conditionsForArea(area);
    }
  }

  // A photo taken for this search beats the area's stored one: the user
  // took it now, for this spot, and the stored one is context.
  //
  // In want mode the photo shows the **area**, not a plant — which is
  // exactly why the area's own photo is a valid substitute.
  const photoSource =
    captureData.photo ?? (captureData.mode === 'want' ? areaPhotoUri : null);

  let photo: PhotoPayload | null = null;
  if (photoSource) {
    try {
      photo = await photoUriToPayload(photoSource);
    } catch (err) {
      // A broken photo shouldn't sink the request when there is other
      // evidence; with no other evidence the API would 400 anyway.
      if (!captureData.textNote) throw err;
      console.warn('[aiSuggestions] Skipping photo, could not encode it:', err);
    }
  }

  return {
    photo,
    areaName,
    areaDescription,
    areaConditions,
    locationConditions,
    textNote: captureData.textNote || undefined,
  };
}

async function fetchFromApi(
  captureData: CaptureData,
  conditions?: LocalConditions,
  constraints?: SuggestConstraints,
): Promise<CandidateResult> {
  const context = await buildRequestContext(captureData);
  const photoFields = context.photo
    ? { photoBase64: context.photo.photoBase64, mediaType: context.photo.mediaType }
    : {};

  // The area's own location wins over whatever the caller passed: it
  // knows which place this spot is in.
  const effectiveConditions = context.locationConditions ?? conditions;

  if (captureData.mode === 'want') {
    const existingPlants = captureData.targetAreaId
      ? (await getPlantsByAreaId(captureData.targetAreaId)).map((p) => p.name)
      : undefined;

    // The spot's own facts, when the area has them. A partially filled
    // area sends nothing rather than a branch the API would reject.
    const placement = areaToPlacement(context.areaConditions);
    // Both branches together is a 400, so when the spot disagrees with
    // the user's general setting the spot wins — it is the one being
    // planted.
    const dropConditions = settingsConflict(context.areaConditions, effectiveConditions);

    const response = await suggestPlantsForArea({
      ...photoFields,
      existingPlants: existingPlants?.length ? existingPlants : undefined,
      textNote: context.textNote,
      conditions: dropConditions ? undefined : effectiveConditions ?? undefined,
      constraints,
      ...(placement ? { placement } : {}),
    });
    return {
      candidates: response.candidates,
      outcome: response.outcome,
      guidance: response.guidance,
    };
  }

  const response = await identifyPlant({
    ...photoFields,
    textNote: context.textNote,
    areaName: context.areaName,
    areaDescription: context.areaDescription,
    conditions: effectiveConditions ?? undefined,
  });
  return {
    candidates: response.candidates,
    outcome: response.outcome,
    guidance: response.guidance,
  };
}

/**
 * Per-capture memo of the fetched result.
 *
 * The hooks pass the same `CaptureData` object for the initial load and
 * for pagination, so keying by object identity lets one API call — and
 * one quota unit — serve them all. This is a *request* memo, not the
 * profile cache: list results are per-request and never persisted.
 *
 * Failed fetches are evicted so a retry hits the network again.
 */
const resultCache = new WeakMap<CaptureData, Promise<CandidateResult>>();

function getResult(
  captureData: CaptureData,
  conditions?: LocalConditions,
  constraints?: SuggestConstraints,
): Promise<CandidateResult> {
  if (!environment.features.aiAnalysis) {
    return new Promise((resolve) =>
      setTimeout(() => resolve(dummyResult(captureData.mode)), SIMULATED_DELAY_MS),
    );
  }

  let promise = resultCache.get(captureData);
  if (!promise) {
    promise = fetchFromApi(captureData, conditions, constraints);
    promise.catch(() => resultCache.delete(captureData));
    resultCache.set(captureData, promise);
  }
  return promise;
}

// ── Public API ─────────────────────────────────────────────────────

/** Every candidate for this capture, best first. */
export function getCandidates(
  captureData: CaptureData,
  conditions?: LocalConditions,
  constraints?: SuggestConstraints,
): Promise<CandidateResult> {
  return getResult(captureData, conditions, constraints);
}

export interface PaginatedCandidatesResult extends CandidateResult {
  hasMore: boolean;
}

/**
 * A page of candidates.
 *
 * The API returns the whole (short) list in one response, so pagination
 * is sliced from the per-capture memo and `loadMore` never costs another
 * quota unit.
 */
export async function getCandidatesPaginated(
  captureData: CaptureData,
  offset: number,
  limit: number,
  conditions?: LocalConditions,
  constraints?: SuggestConstraints,
): Promise<PaginatedCandidatesResult> {
  const result = await getResult(captureData, conditions, constraints);
  return {
    candidates: result.candidates.slice(offset, offset + limit).map((c) => ({ ...c })),
    outcome: result.outcome,
    guidance: result.guidance,
    hasMore: offset + limit < result.candidates.length,
  };
}

/** The single best candidate, or `null` when the outcome was empty. */
export async function getTopCandidate(
  captureData: CaptureData,
  conditions?: LocalConditions,
): Promise<CandidateSummary | null> {
  const result = await getResult(captureData, conditions);
  return result.candidates.length ? { ...result.candidates[0] } : null;
}
