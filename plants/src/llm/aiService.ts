import Anthropic from '@anthropic-ai/sdk';
import {
  IDENTIFY_PLANT_SYSTEM,
  SUGGEST_PLANTS_SYSTEM,
  SUGGESTIONS_SCHEMA,
  CARE_PLAN_SYSTEM,
  CARE_PLAN_SCHEMA,
} from './prompts';

// Reads ANTHROPIC_API_KEY from the environment (injected via SSM in ECS).
const anthropic = new Anthropic();

const MODEL = 'claude-opus-4-8';

export type ImageMediaType = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif';

export const SUPPORTED_MEDIA_TYPES: ImageMediaType[] = [
  'image/jpeg', 'image/png', 'image/webp', 'image/gif',
];

/** Thrown when the model declines the request (stop_reason: "refusal"). */
export class AIRefusalError extends Error {
  constructor() {
    super('The AI model declined this request');
    this.name = 'AIRefusalError';
  }
}

export interface PlantAISuggestion {
  name: string;
  species: string;
  matchScore: number;
  notes: string;
  watering: string;
  light: string;
  otherCare: string;
  difficulty: 'Easy' | 'Moderate' | 'Hard';
  heightRange: string;
  soilType: string;
  phMin: number;
  phMax: number;
  phDescriptor: string;
}

export interface CarePlanReminder {
  category: 'watering' | 'fertilizing' | 'pruning' | 'winter_maintenance' | 'other';
  short_name: string;
  description: string;
  pattern_type: 'EVERY_N_WEEKS' | 'TIMES_PER_WEEK';
  every_n_weeks: number | null;
  times_per_week: number | null;
  start_month_day: string;
  end_month_day: string;
  time_of_day: string;
}

export interface CarePlan {
  plan_summary: string;
  reminders: CarePlanReminder[];
}

async function structuredCall<T>(
  system: string,
  schema: Record<string, unknown>,
  content: Anthropic.ContentBlockParam[],
): Promise<T> {
  const response = await anthropic.messages.create({
    model: MODEL,
    max_tokens: 16000,
    thinking: { type: 'adaptive' },
    system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
    output_config: { format: { type: 'json_schema', schema } },
    messages: [{ role: 'user', content }],
  });

  if (response.stop_reason === 'refusal') {
    throw new AIRefusalError();
  }

  const textBlock = response.content.find(
    (b): b is Anthropic.TextBlock => b.type === 'text',
  );
  if (!textBlock) {
    throw new Error('AI response contained no text block');
  }
  return JSON.parse(textBlock.text) as T;
}

function imageBlock(photoBase64: string, mediaType: ImageMediaType): Anthropic.ContentBlockParam {
  return {
    type: 'image',
    source: { type: 'base64', media_type: mediaType, data: photoBase64 },
  };
}

// ── F1: identify_plant ─────────────────────────────────────────────

export interface IdentifyPlantInput {
  photoBase64?: string;
  mediaType?: ImageMediaType;
  textNote?: string;
  voiceTranscript?: string;
  areaName?: string;
  areaDescription?: string;
  climateContext?: string;
  locale?: string;
}

export async function identifyPlant(
  input: IdentifyPlantInput,
): Promise<{ candidates: PlantAISuggestion[] }> {
  const content: Anthropic.ContentBlockParam[] = [];
  if (input.photoBase64 && input.mediaType) {
    content.push(imageBlock(input.photoBase64, input.mediaType));
  }
  content.push({
    type: 'text',
    text: [
      `Locale: ${input.locale ?? 'en'}`,
      'Mode: the user HAS this plant.',
      `Text note from the user: ${input.textNote || 'none'}`,
      `Voice-note transcript: ${input.voiceTranscript || 'none'}`,
      `Location context: ${input.areaName || 'unknown'} — ${input.areaDescription || 'no description'}`,
      `Climate context: ${input.climateContext || 'unknown'}`,
      '',
      'Identify the plant and return the candidates.',
    ].join('\n'),
  });

  return structuredCall(IDENTIFY_PLANT_SYSTEM, SUGGESTIONS_SCHEMA as unknown as Record<string, unknown>, content);
}

// ── F2: suggest_plants_for_area ────────────────────────────────────

export interface SuggestPlantsInput {
  photoBase64?: string;
  mediaType?: ImageMediaType;
  areaName?: string;
  areaDescription?: string;
  existingPlants?: string[];
  textNote?: string;
  voiceTranscript?: string;
  climateContext?: string;
  locale?: string;
}

export async function suggestPlantsForArea(
  input: SuggestPlantsInput,
): Promise<{ candidates: PlantAISuggestion[] }> {
  const content: Anthropic.ContentBlockParam[] = [];
  if (input.photoBase64 && input.mediaType) {
    content.push(imageBlock(input.photoBase64, input.mediaType));
  }
  content.push({
    type: 'text',
    text: [
      `Locale: ${input.locale ?? 'en'}`,
      'Mode: the user WANTS a new plant.',
      `Target location: ${input.areaName || 'not specified — assume a typical home'}`,
      `Location description: ${input.areaDescription || 'none'}`,
      `Plants already in this location: ${input.existingPlants?.length ? input.existingPlants.join(', ') : 'none'}`,
      `User's wishes (text note): ${input.textNote || 'none'}`,
      `Voice-note transcript: ${input.voiceTranscript || 'none'}`,
      `Climate context: ${input.climateContext || 'unknown'}`,
      '',
      'Recommend plants for this location.',
    ].join('\n'),
  });

  return structuredCall(SUGGEST_PLANTS_SYSTEM, SUGGESTIONS_SCHEMA as unknown as Record<string, unknown>, content);
}

// ── F3: generate_care_plan ─────────────────────────────────────────

export interface GenerateCarePlanInput {
  plant: Record<string, unknown>;
  area?: Record<string, unknown> | null;
  existingReminders?: Record<string, unknown>[];
  climateContext?: string;
  locale?: string;
}

export async function generateCarePlan(input: GenerateCarePlanInput): Promise<CarePlan> {
  const content: Anthropic.ContentBlockParam[] = [
    {
      type: 'text',
      text: [
        `Locale: ${input.locale ?? 'en'}`,
        `Today's date: ${new Date().toISOString().slice(0, 10)}`,
        `Hemisphere / climate: ${input.climateContext || 'unknown'}`,
        '',
        `Plant (JSON): ${JSON.stringify(input.plant)}`,
        `Its location (JSON): ${input.area ? JSON.stringify(input.area) : 'unassigned — assume indoors'}`,
        `Existing reminders for this plant (avoid duplicates): ${JSON.stringify(input.existingReminders ?? [])}`,
        '',
        'Design the care plan.',
      ].join('\n'),
    },
  ];

  const plan = await structuredCall<CarePlan>(
    CARE_PLAN_SYSTEM,
    CARE_PLAN_SCHEMA as unknown as Record<string, unknown>,
    content,
  );

  // Defense in depth: clamp cadences so a bad value can never reach the
  // client's occurrence generator (which advances a date cursor by interval).
  for (const r of plan.reminders) {
    if (r.pattern_type === 'EVERY_N_WEEKS') {
      r.every_n_weeks = Math.max(1, Math.floor(r.every_n_weeks ?? 1));
      r.times_per_week = null;
    } else {
      r.times_per_week = Math.min(7, Math.max(1, Math.floor(r.times_per_week ?? 1)));
      r.every_n_weeks = null;
    }
  }
  return plan;
}
