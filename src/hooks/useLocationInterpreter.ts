/**
 * The describe-your-garden conversation.
 *
 * One text field, then at most one round of questions, then a readback
 * the user can accept or correct. The hook owns the session so callers
 * never have to remember that the endpoint is stateless.
 */

import { useCallback, useState } from 'react';
import {
  continueInterpretation,
  startInterpretation,
} from '../services/locationInterpreter';
import type { InterpretSession } from '../services/locationInterpreter';
import { describeSuggestionError } from './aiErrors';
import type {
  InterpretAnswer,
  InterpretLocationResponse,
  InterpretScope,
  LocalConditions,
} from '../api';

export interface UseLocationInterpreterResult {
  isWorking: boolean;
  /** The latest response, or `null` before the first call. */
  result: InterpretLocationResponse | null;
  error: string | null;
  /** True while the user still owes the model an answer. */
  needsAnswers: boolean;
  describe: (description: string, setting?: 'indoor' | 'outdoor') => Promise<void>;
  answer: (answers: InterpretAnswer[]) => Promise<void>;
  reset: () => void;
}

export function useLocationInterpreter(
  scope: InterpretScope,
  generalConditions?: LocalConditions | null,
): UseLocationInterpreterResult {
  const [session, setSession] = useState<InterpretSession | null>(null);
  const [result, setResult] = useState<InterpretLocationResponse | null>(null);
  const [isWorking, setIsWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The hint given on the first round, resent on every later one: the
  // endpoint is stateless, so a setting dropped at the refinement step
  // is a setting the model never sees again.
  const [settingHint, setSettingHint] = useState<'indoor' | 'outdoor'>();

  const describe = useCallback(
    async (description: string, setting?: 'indoor' | 'outdoor') => {
      const trimmed = description.trim();
      if (!trimmed) return;

      setIsWorking(true);
      setError(null);
      setSettingHint(setting);
      try {
        const next = await startInterpretation({
          description: trimmed,
          scope,
          setting,
          generalConditions: generalConditions ?? undefined,
        });
        setSession(next.session);
        setResult(next.response);
      } catch (err) {
        setError(
          describeSuggestionError(err, "Couldn't work that out. Try describing it again."),
        );
      } finally {
        setIsWorking(false);
      }
    },
    [scope, generalConditions],
  );

  const answer = useCallback(
    async (answers: InterpretAnswer[]) => {
      if (!session) return;
      setIsWorking(true);
      setError(null);
      try {
        const next = await continueInterpretation(session, answers, settingHint);
        setSession(next.session);
        setResult(next.response);
      } catch (err) {
        setError(describeSuggestionError(err, "Couldn't work that out. Try again."));
      } finally {
        setIsWorking(false);
      }
    },
    [session, settingHint],
  );

  const reset = useCallback(() => {
    setSession(null);
    setResult(null);
    setError(null);
    setSettingHint(undefined);
  }, []);

  return {
    isWorking,
    result,
    error,
    needsAnswers: result?.outcome === 'needs_refinement',
    describe,
    answer,
    reset,
  };
}
