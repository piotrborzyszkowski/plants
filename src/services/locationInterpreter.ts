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
