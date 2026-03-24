/**
 * ThinkingIndicatorContext
 *
 * Bridges the framework-agnostic ThinkingIndicatorService into React.
 * Wrap your app with <ThinkingIndicatorProvider> and read state via
 * `useThinkingIndicator()`.
 *
 * Example:
 *   const { isThinking } = useThinkingIndicator();
 *   // → true when at least one tracked call has exceeded the delay
 */

import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  thinkingIndicator,
  type TrackOptions,
} from '../services/thinkingIndicator';

// ── Context ────────────────────────────────────────────────────────────

interface ThinkingIndicatorContextValue {
  /** `true` when one or more backend calls are in the "thinking" state. */
  isThinking: boolean;

  /**
   * Wrap a backend-call promise so it participates in the global thinking
   * indicator. Equivalent to `thinkingIndicator.track(promise, options)`.
   */
  track: <T>(promise: Promise<T>, options?: TrackOptions) => Promise<T>;

  /** Immediately dismiss the indicator and cancel pending timers. */
  cancelAll: () => void;
}

const ThinkingIndicatorContext = createContext<ThinkingIndicatorContextValue>({
  isThinking: false,
  track: (p) => p,
  cancelAll: () => {},
});

// ── Provider ───────────────────────────────────────────────────────────

export function ThinkingIndicatorProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [isThinking, setIsThinking] = useState(thinkingIndicator.isThinking);

  useEffect(() => {
    const unsub = thinkingIndicator.subscribe(setIsThinking);
    return unsub;
  }, []);

  const value: ThinkingIndicatorContextValue = React.useMemo(
    () => ({
      isThinking,
      track: <T,>(promise: Promise<T>, options?: TrackOptions) =>
        thinkingIndicator.track(promise, options),
      cancelAll: () => thinkingIndicator.cancelAll(),
    }),
    [isThinking],
  );

  return (
    <ThinkingIndicatorContext.Provider value={value}>
      {children}
    </ThinkingIndicatorContext.Provider>
  );
}

// ── Hook ───────────────────────────────────────────────────────────────

export function useThinkingIndicator(): ThinkingIndicatorContextValue {
  return useContext(ThinkingIndicatorContext);
}
