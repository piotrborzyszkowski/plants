/**
 * AI Plant Suggestions — Dummy Implementation
 *
 * This module simulates an AI backend that provides plant identification
 * and care suggestions based on captured data (photo, audio, text).
 *
 * ─── SWAP GUIDE ───────────────────────────────────────────────────────
 * To connect a real AI backend, replace the body of `getPlantSuggestions`
 * with an HTTP call to your AI service. The `PlantAISuggestion` interface
 * and the function signature should remain the same so that consuming
 * code (hooks, screens) requires no changes.
 *
 * `CaptureData.targetAreaId` is available in the input and can be used
 * to include Area context in the LLM prompt (e.g. resolve the Area
 * object and append its name/description to the prompt).
 * ──────────────────────────────────────────────────────────────────────
 */

import type { CaptureData } from '../navigation/types';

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
}

// ── Dummy data sets ────────────────────────────────────────────────

const DUMMY_EXISTING_PLANT: PlantAISuggestion = {
  name: 'Monstera Deliciosa',
  species: 'Monstera',
  notes: 'Healthy specimen with fenestrated leaves. Prefers humid environment.',
  watering: 'Every 7–10 days, let top 2 inches of soil dry out between waterings.',
  light: 'Bright indirect light. Avoid direct afternoon sun.',
  otherCare: 'Mist leaves weekly. Wipe dust off leaves monthly. Fertilise every 4 weeks in spring/summer.',
};

const DUMMY_PLANNED_PLANT: PlantAISuggestion = {
  name: 'Ficus Lyrata',
  species: 'Ficus',
  notes: 'Great choice for an indoor statement plant. Thrives in consistent conditions.',
  watering: 'Every 10 days. Water thoroughly and allow soil to dry between sessions.',
  light: 'Bright indirect to medium light. Rotate pot quarterly for even growth.',
  otherCare: 'Avoid drafts and sudden temperature changes. Feed monthly during growing season.',
};

// ── Simulated network delay (ms) ──────────────────────────────────

const SIMULATED_DELAY_MS = 600;

// ── Public API ─────────────────────────────────────────────────────

/**
 * Fetch AI-generated suggestions for a plant based on captured data.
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
  // Simulate network latency
  await new Promise((resolve) => setTimeout(resolve, SIMULATED_DELAY_MS));

  // Pick dummy data based on the capture mode
  const suggestions =
    captureData.mode === 'want'
      ? { ...DUMMY_PLANNED_PLANT }
      : { ...DUMMY_EXISTING_PLANT };

  return suggestions;
}
