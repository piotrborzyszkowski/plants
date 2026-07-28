/**
 * Collecting growing conditions from one sentence.
 *
 * The alternative is a form — setting, climate zone, wind exposure, soil
 * texture, pH, drainage — which is the onboarding nobody finishes, and
 * the reason `conditions` used to arrive empty. `interpret-location`
 * takes "Kaszuby" or "bright south-facing windowsill" and returns the
 * whole object.
 *
 * Two things make this safe to trust:
 *
 * - **`resolved` is verified, not asserted.** The server runs the
 *   model's draft through the same validator it applies to a
 *   client-supplied `conditions`, so a resolved result can be passed
 *   straight to the other endpoints.
 * - **The call is stateless.** A refinement round has to resend the
 *   original description alongside the answers, which is what
 *   {@link continueInterpretation} exists to get right.
 */

import { environment } from '../config';
import { interpretLocation } from '../api';
import type {
  InterpretAnswer,
  InterpretLocationResponse,
  InterpretScope,
  LocalConditions,
  RefinementQuestion,
} from '../api';

/**
 * A conversation in progress: the description that started it, plus
 * everything answered since. Held so a second round can resend both.
 */
export interface InterpretSession {
  description: string;
  scope: InterpretScope;
  generalConditions?: LocalConditions;
  answers: InterpretAnswer[];
}

export interface InterpretResult {
  session: InterpretSession;
  response: InterpretLocationResponse;
}

/** Start a fresh interpretation from a description. */
export function startInterpretation(args: {
  description: string;
  scope: InterpretScope;
  setting?: 'indoor' | 'outdoor';
  generalConditions?: LocalConditions;
}): Promise<InterpretResult> {
  const session: InterpretSession = {
    description: args.description,
    scope: args.scope,
    generalConditions: args.generalConditions,
    answers: [],
  };
  return run(session, args.setting);
}

/**
 * Answer the outstanding questions and ask again.
 *
 * Answers accumulate across rounds — an earlier answer stays relevant,
 * and dropping it would let the model re-ask something already settled.
 */
export function continueInterpretation(
  session: InterpretSession,
  answers: InterpretAnswer[],
  setting?: 'indoor' | 'outdoor',
): Promise<InterpretResult> {
  const merged = new Map(session.answers.map((a) => [a.questionId, a]));
  for (const answer of answers) merged.set(answer.questionId, answer);

  return run({ ...session, answers: [...merged.values()] }, setting);
}

async function run(
  session: InterpretSession,
  setting?: 'indoor' | 'outdoor',
): Promise<InterpretResult> {
  if (!environment.features.aiAnalysis) {
    return { session, response: dummyResponse(session) };
  }

  const response = await interpretLocation({
    description: session.description,
    scope: session.scope,
    setting,
    generalConditions: session.generalConditions,
    // The endpoint is stateless: the description goes up every time.
    answers: session.answers.length ? session.answers : undefined,
  });

  return { session, response };
}

/**
 * Text for a question the server could not localise.
 *
 * `localized: false` marks the English fallback the server synthesizes
 * when the model asks nothing but the result is incomplete. The contract
 * gives `targetField` precisely so a client can substitute its own copy.
 */
const FALLBACK_QUESTION: Record<string, string> = {
  'conditions.outdoor.climateZone': 'Which region or nearest town is this?',
  'conditions.outdoor.windExposure': 'How exposed to wind is it?',
  'conditions.indoor.humidity': 'How humid is the air indoors?',
  'placement.outdoor.directSunHours': 'How many hours of direct sun does it get?',
  'placement.indoor.directSunHours': 'How many hours of direct sun does it get?',
  'placement.indoor.windowDistance': 'How far is it from the nearest window?',
};

/** The question to show, preferring our own copy over an unlocalised one. */
export function questionText(question: RefinementQuestion): string {
  if (question.localized) return question.question;
  return FALLBACK_QUESTION[question.targetField] ?? question.question;
}

// ── Dummy (Alpha1) ─────────────────────────────────────────────────

/**
 * Local-only builds get a plausible interpretation, including the
 * refinement round — the branch most likely to be wrong is the one that
 * never runs during development.
 */
function dummyResponse(session: InterpretSession): InterpretLocationResponse {
  const mentionsRegion = /[a-z]{4,}/i.test(session.description);
  const answered = session.answers.length > 0;

  if (!mentionsRegion && !answered) {
    return {
      schemaVersion: 4,
      outcome: 'needs_refinement',
      conditions: null,
      placement: null,
      setting: 'outdoor',
      confidence: 'low',
      interpretation: 'An outdoor spot, but I could not place it on a map.',
      assumptions: [],
      questions: [
        {
          id: 'region',
          question: 'Which region or nearest town is this?',
          why: 'It decides which plants survive your winter.',
          answerType: 'text',
          options: [],
          targetField: 'conditions.outdoor.climateZone',
          localized: true,
        },
      ],
    };
  }

  if (session.scope === 'area') {
    return {
      schemaVersion: 4,
      outcome: 'resolved',
      conditions: null,
      placement: { outdoor: { directSunHours: 6, sunDirection: 'SW' } },
      setting: 'outdoor',
      confidence: 'medium',
      interpretation: 'A bright spot getting about six hours of sun, facing south-west.',
      assumptions: ['Assumed roughly six hours of direct sun in summer.'],
      questions: [],
    };
  }

  return {
    schemaVersion: 4,
    outcome: 'resolved',
    conditions: {
      setting: 'outdoor',
      outdoor: {
        climateZone: { system: 'USDA', zone: '7b' },
        windExposure: 'normal',
        soilTexture: 'loam',
        winterMinC: -15,
      },
      hemisphere: 'northern',
      regionName: 'Kaszuby, northern Poland',
    },
    placement: null,
    setting: 'outdoor',
    confidence: 'high',
    interpretation:
      'A garden in Kaszuby, northern Poland — a humid continental climate, ' +
      'USDA zone 7b, with winters down to about -15 °C.',
    assumptions: [
      'Assumed loam soil, which is typical for the region.',
      'Assumed normal wind exposure.',
    ],
    questions: [],
  };
}
