/**
 * Generating and inserting a plant's care reminders.
 *
 * One call, one confirmation, no review screen: the plan arrives whole
 * and is edited afterwards through the ordinary reminder UI, which
 * already does that job better than a bespoke screen would.
 *
 * Nothing is written until the response is complete — a failure part-way
 * through leaves the plant exactly as it was.
 */

import { useCallback, useState } from 'react';
import { useReminders } from '../data/RemindersContext';
import { buildCarePlan } from '../services/carePlan';
import { describeSuggestionError } from './aiErrors';
import type { Area, Plant, Reminder } from '../models';
import type { LocalConditions } from '../api';

export interface CarePlanReceipt {
  /** The server's summary of what it scheduled. */
  summary: string;
  count: number;
  /** Why routine watering is absent, when it is. */
  suppressedReason: string | null;
}

export interface UseCarePlanResult {
  /** True while the AI call is in flight. */
  isGenerating: boolean;
  /** Set once a plan has been inserted; dismissible. */
  receipt: CarePlanReceipt | null;
  error: string | null;
  generate: (args: GenerateArgs) => Promise<void>;
  dismissReceipt: () => void;
  clearError: () => void;
}

interface GenerateArgs {
  plant: Plant;
  area?: Area | null;
  existingReminders?: Reminder[];
  conditions?: LocalConditions | null;
}

export function useCarePlan(): UseCarePlanResult {
  const { createReminders } = useReminders();
  const [isGenerating, setIsGenerating] = useState(false);
  const [receipt, setReceipt] = useState<CarePlanReceipt | null>(null);
  const [error, setError] = useState<string | null>(null);

  const generate = useCallback(
    async ({ plant, area, existingReminders, conditions }: GenerateArgs) => {
      if (!plant.care) return;
      setIsGenerating(true);
      setError(null);
      try {
        const plan = await buildCarePlan({ plant, area, existingReminders, conditions });
        // The write happens here and only here, once the whole plan is
        // in hand.
        await createReminders(plan.reminders);
        setReceipt({
          summary: plan.summary,
          count: plan.reminders.length,
          suppressedReason: plan.suppressedReason,
        });
      } catch (err) {
        setError(
          describeSuggestionError(err, "Couldn't build a care plan just now. Try again."),
        );
      } finally {
        setIsGenerating(false);
      }
    },
    [createReminders],
  );

  return {
    isGenerating,
    receipt,
    error,
    generate,
    dismissReceipt: useCallback(() => setReceipt(null), []),
    clearError: useCallback(() => setError(null), []),
  };
}
