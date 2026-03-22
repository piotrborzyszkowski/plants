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
