/**
 * AI Plant Suggestions — Dummy Implementation
 *
 * This module simulates an AI backend that provides plant identification
 * and care suggestions based on captured data (photo, audio, text).
 *
 * ─── SWAP GUIDE ───────────────────────────────────────────────────────
 * To connect a real AI backend, replace the bodies of `getPlantSuggestions`
 * and `getPlantSuggestionsList` with HTTP calls to your AI service.
 * The interfaces and function signatures should remain the same so that
 * consuming code (hooks, screens) requires no changes.
 *
 * `CaptureData.targetAreaId` is available in the input and can be used
 * to include Area context in the LLM prompt (e.g. resolve the Area
 * object and append its name/description to the prompt).
 * ──────────────────────────────────────────────────────────────────────
 */

import type { CaptureData } from '../navigation/types';

// ── Match quality ──────────────────────────────────────────────────

export type MatchQuality = 'Perfect' | 'Good' | 'OK';

export type Difficulty = 'Easy' | 'Moderate' | 'Hard';

/**
 * Map a numeric score (0–100) to a human-readable match quality label.
 * High score (≥80) → Perfect, medium (≥50) → Good, low → OK.
 */
export function scoreToMatchQuality(score: number | undefined | null): MatchQuality | null {
  if (score == null) return null;
  if (score >= 80) return 'Perfect';
  if (score >= 50) return 'Good';
  return 'OK';
}

// ── Response type ──────────────────────────────────────────────────

/**
 * Shape of the AI-suggested values for the Add Plant form.
 *
 * Note: `status` is intentionally excluded — the user's capture-mode
 * selection ("have" / "want") is the single source of truth for status.
 */
export interface PlantAISuggestion {
  name: string;
  species: string;
  notes: string;
  watering: string;
  light: string;
  otherCare: string;
  /** Numeric match confidence 0–100 returned by the AI backend. */
  matchScore?: number;
  /** Difficulty level for caring for this plant. */
  difficulty?: Difficulty;
  /** Approximate height range, e.g. "30–60 cm". */
  heightRange?: string;
  /** Preferred soil type, e.g. "Well-draining loam". */
  soilType?: string;
  /** Minimum preferred soil pH. */
  phMin?: number;
  /** Maximum preferred soil pH. */
  phMax?: number;
  /** Optional pH descriptor, e.g. "slightly acidic". */
  phDescriptor?: string;
}

// ── Dummy data sets ────────────────────────────────────────────────

const DUMMY_EXISTING_PLANTS: PlantAISuggestion[] = [
  {
    name: 'Monstera Deliciosa',
    species: 'Monstera',
    notes: 'Healthy specimen with fenestrated leaves. Prefers humid environment.',
    watering: 'Every 7–10 days, let top 2 inches of soil dry out between waterings.',
    light: 'Bright indirect light',
    otherCare: 'Mist leaves weekly. Wipe dust off leaves monthly. Fertilise every 4 weeks in spring/summer.',
    matchScore: 95,
    difficulty: 'Easy',
    heightRange: '60–120 cm',
    soilType: 'Well-draining peat mix',
    phMin: 5.5,
    phMax: 7.0,
    phDescriptor: 'slightly acidic',
  },
  {
    name: 'Philodendron Birkin',
    species: 'Philodendron',
    notes: 'Compact grower with striking white-pinstripe variegation.',
    watering: 'Every 7–10 days, keep soil lightly moist.',
    light: 'Medium to bright indirect light',
    otherCare: 'Wipe leaves to remove dust. Fertilise monthly in growing season.',
    matchScore: 72,
    difficulty: 'Easy',
    heightRange: '30–50 cm',
    soilType: 'Rich, well-draining potting mix',
    phMin: 5.0,
    phMax: 6.0,
    phDescriptor: 'acidic',
  },
  {
    name: 'Calathea Orbifolia',
    species: 'Calathea',
    notes: 'Large round leaves with silver-green stripes. Sensitive to water quality.',
    watering: 'Every 5–7 days with filtered water. Keep soil evenly moist.',
    light: 'Low to medium indirect light',
    otherCare: 'High humidity required. Avoid direct sun. Use distilled water if possible.',
    matchScore: 45,
    difficulty: 'Hard',
    heightRange: '40–80 cm',
    soilType: 'Peat-based with perlite',
    phMin: 6.0,
    phMax: 7.0,
    phDescriptor: 'slightly acidic to neutral',
  },
  {
    name: 'Pothos Golden',
    species: 'Epipremnum aureum',
    notes: 'Trailing vine with heart-shaped golden-green leaves. Very hardy.',
    watering: 'Every 7–14 days. Tolerates drought well.',
    light: 'Low to bright indirect light',
    otherCare: 'Trim to encourage bushier growth. Fertilise every 2 months.',
    matchScore: 60,
    difficulty: 'Easy',
    heightRange: '20–40 cm (trailing)',
    soilType: 'Standard potting mix',
    phMin: 6.1,
    phMax: 6.5,
    phDescriptor: 'slightly acidic',
  },
  {
    name: 'Snake Plant',
    species: 'Dracaena trifasciata',
    notes: 'Upright, architectural leaves. Excellent air purifier.',
    watering: 'Every 14–21 days. Very drought tolerant.',
    light: 'Low to bright indirect light',
    otherCare: 'Avoid overwatering. Wipe leaves occasionally.',
    matchScore: 55,
    difficulty: 'Easy',
    heightRange: '30–120 cm',
    soilType: 'Sandy, well-draining mix',
    phMin: 5.5,
    phMax: 7.5,
    phDescriptor: 'slightly acidic to neutral',
  },
  {
    name: 'Alocasia Polly',
    species: 'Alocasia',
    notes: 'Dramatic arrowhead leaves with silver veining. Needs consistent care.',
    watering: 'Every 5–7 days. Keep soil lightly moist but not soggy.',
    light: 'Bright indirect light',
    otherCare: 'High humidity. Mist regularly. Watch for spider mites.',
    matchScore: 40,
    difficulty: 'Hard',
    heightRange: '30–60 cm',
    soilType: 'Loose, well-draining aroid mix',
    phMin: 5.5,
    phMax: 6.5,
    phDescriptor: 'acidic',
  },
  {
    name: 'ZZ Plant',
    species: 'Zamioculcas zamiifolia',
    notes: 'Glossy, dark green leaves on thick stems. Nearly indestructible.',
    watering: 'Every 14–21 days. Let soil dry completely.',
    light: 'Low to medium indirect light',
    otherCare: 'Very low maintenance. Fertilise 2–3 times per year.',
    matchScore: 35,
    difficulty: 'Easy',
    heightRange: '40–80 cm',
    soilType: 'Well-draining cactus mix',
    phMin: 6.0,
    phMax: 7.0,
    phDescriptor: 'neutral',
  },
];

const DUMMY_PLANNED_PLANTS: PlantAISuggestion[] = [
  {
    name: 'Ficus Lyrata',
    species: 'Ficus',
    notes: 'Great choice for an indoor statement plant. Thrives in consistent conditions.',
    watering: 'Every 10 days. Water thoroughly and allow soil to dry between sessions.',
    light: 'Bright indirect to medium light',
    otherCare: 'Avoid drafts and sudden temperature changes. Feed monthly during growing season.',
    matchScore: 88,
    difficulty: 'Moderate',
    heightRange: '100–180 cm',
    soilType: 'Well-draining loam',
    phMin: 6.0,
    phMax: 7.0,
    phDescriptor: 'slightly acidic',
  },
  {
    name: 'Ficus Elastica',
    species: 'Ficus',
    notes: 'Rubber plant — bold, glossy leaves. Very forgiving and easy to grow.',
    watering: 'Every 7–14 days. Tolerates some neglect.',
    light: 'Bright indirect light',
    otherCare: 'Wipe leaves monthly. Prune to control shape. Fertilise in spring/summer.',
    matchScore: 64,
    difficulty: 'Easy',
    heightRange: '60–150 cm',
    soilType: 'Well-draining potting mix',
    phMin: 6.0,
    phMax: 6.5,
    phDescriptor: 'slightly acidic',
  },
  {
    name: 'Strelitzia Nicolai',
    species: 'Strelitzia',
    notes: 'Giant bird of paradise — dramatic, tropical look. Needs space.',
    watering: 'Every 7–10 days. Let soil dry slightly between waterings.',
    light: 'Bright direct to indirect light',
    otherCare: 'Mist occasionally. Rotate for even growth. Fertilise monthly in warm months.',
    matchScore: 38,
    difficulty: 'Moderate',
    heightRange: '120–200 cm',
    soilType: 'Rich, loamy soil with good drainage',
    phMin: 5.5,
    phMax: 7.5,
    phDescriptor: 'slightly acidic to neutral',
  },
  {
    name: 'Majesty Palm',
    species: 'Ravenea rivularis',
    notes: 'Elegant tropical palm. Adds a lush, resort-like feel to any room.',
    watering: 'Every 7 days. Keep soil consistently moist.',
    light: 'Bright indirect light',
    otherCare: 'Mist frequently. Feed with palm fertiliser in growing season.',
    matchScore: 52,
    difficulty: 'Moderate',
    heightRange: '100–250 cm',
    soilType: 'Peat-based acidic mix',
    phMin: 5.0,
    phMax: 6.0,
    phDescriptor: 'acidic',
  },
  {
    name: 'Parlour Palm',
    species: 'Chamaedorea elegans',
    notes: 'Classic indoor palm. Compact, low-light tolerant, and easy to care for.',
    watering: 'Every 7–10 days. Allow top inch to dry.',
    light: 'Low to medium indirect light',
    otherCare: 'Low maintenance. Fertilise every 2 months in spring/summer.',
    matchScore: 48,
    difficulty: 'Easy',
    heightRange: '60–120 cm',
    soilType: 'Peat-based potting mix',
    phMin: 5.5,
    phMax: 6.5,
    phDescriptor: 'slightly acidic',
  },
  {
    name: 'Bird of Paradise',
    species: 'Strelitzia reginae',
    notes: 'Smaller cousin of Nicolai. Can flower indoors with enough light.',
    watering: 'Every 7–10 days. Let top soil dry between waterings.',
    light: 'Bright direct to indirect light',
    otherCare: 'Rotate regularly. Fertilise monthly in growing season.',
    matchScore: 42,
    difficulty: 'Moderate',
    heightRange: '80–150 cm',
    soilType: 'Well-draining loamy mix',
    phMin: 5.5,
    phMax: 7.0,
    phDescriptor: 'slightly acidic',
  },
  {
    name: 'Yucca',
    species: 'Yucca elephantipes',
    notes: 'Tough, architectural plant with sword-like leaves. Very drought tolerant.',
    watering: 'Every 14–21 days. Very forgiving.',
    light: 'Bright direct to indirect light',
    otherCare: 'Minimal care needed. Fertilise 2–3 times per year.',
    matchScore: 30,
    difficulty: 'Easy',
    heightRange: '60–200 cm',
    soilType: 'Sandy, well-draining mix',
    phMin: 6.0,
    phMax: 7.5,
    phDescriptor: 'neutral',
  },
];

// ── Simulated network delay (ms) ──────────────────────────────────

const SIMULATED_DELAY_MS = 600;

// ── Public API ─────────────────────────────────────────────────────

/**
 * Fetch a single AI-generated suggestion for a plant based on captured data.
 *
 * Currently returns dummy values. When a real AI backend is available,
 * replace the implementation with a network call — the signature and
 * return type stay the same.
 *
 * @param captureData Data collected on the capture screen (photo, audio, text, mode, targetAreaId).
 * @returns Suggested field values for the Add Plant form.
 */
export async function getPlantSuggestions(
  captureData: CaptureData,
): Promise<PlantAISuggestion> {
  await new Promise((resolve) => setTimeout(resolve, SIMULATED_DELAY_MS));

  const pool =
    captureData.mode === 'want' ? DUMMY_PLANNED_PLANTS : DUMMY_EXISTING_PLANTS;

  return { ...pool[0] };
}

/**
 * Fetch multiple AI-generated plant suggestions ranked by match quality.
 *
 * @param captureData Data collected on the capture screen.
 * @returns Array of suggestions sorted by matchScore (descending).
 */
export async function getPlantSuggestionsList(
  captureData: CaptureData,
): Promise<PlantAISuggestion[]> {
  await new Promise((resolve) => setTimeout(resolve, SIMULATED_DELAY_MS));

  const pool =
    captureData.mode === 'want' ? DUMMY_PLANNED_PLANTS : DUMMY_EXISTING_PLANTS;

  return pool.map((s) => ({ ...s }));
}

// ── Paginated response type ─────────────────────────────────────

export interface PaginatedSuggestionsResult {
  items: PlantAISuggestion[];
  hasMore: boolean;
}

/**
 * Fetch a paginated batch of AI-generated plant suggestions.
 *
 * @param captureData Data collected on the capture screen.
 * @param offset Number of items to skip.
 * @param limit Maximum number of items to return.
 * @returns A batch of suggestions and whether more are available.
 */
export async function getPlantSuggestionsListPaginated(
  captureData: CaptureData,
  offset: number,
  limit: number,
): Promise<PaginatedSuggestionsResult> {
  await new Promise((resolve) => setTimeout(resolve, SIMULATED_DELAY_MS));

  const pool =
    captureData.mode === 'want' ? DUMMY_PLANNED_PLANTS : DUMMY_EXISTING_PLANTS;

  const items = pool.slice(offset, offset + limit).map((s) => ({ ...s }));
  const hasMore = offset + limit < pool.length;

  return { items, hasMore };
}
