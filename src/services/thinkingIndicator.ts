/**
 * Thinking Indicator — framework-agnostic service
 *
 * Provides a unified mechanism to show a "thinking" / loading state in the UI
 * after a configurable delay when a backend call is in flight.
 *
 * ─── USAGE ──────────────────────────────────────────────────────────────
 *
 *   // 1. Create a shared instance (or use the singleton)
 *   import { thinkingIndicator } from '../services/thinkingIndicator';
 *
 *   // 2. Subscribe to state changes (React context, or any listener)
 *   const unsub = thinkingIndicator.subscribe((isThinking) => { ... });
 *
 *   // 3. Wrap any promise-returning backend call
 *   const result = await thinkingIndicator.track(fetchPlants());
 *
 *   // 4. Cancel (e.g. on navigation away) — clears indicator immediately
 *   thinkingIndicator.cancelAll();
 *
 * ─── CONFIGURATION ─────────────────────────────────────────────────────
 *
 *   Default delay is read from `environment.thinkingDelayMs` (500 ms).
 *   Override per-call:  thinkingIndicator.track(promise, { delayMs: 300 })
 *   Override globally:  thinkingIndicator.setDefaultDelay(300)
 *   Per environment:    change `thinkingDelayMs` in src/config/environment.ts
 *
 * ────────────────────────────────────────────────────────────────────────
 */

import { environment } from '../config/environment';

// ── Types ──────────────────────────────────────────────────────────────

export type ThinkingListener = (isThinking: boolean) => void;

export interface TrackOptions {
  /** Override the default delay (ms) before showing the indicator. */
  delayMs?: number;
}

// ── Service ────────────────────────────────────────────────────────────

export class ThinkingIndicatorService {
  private _listeners = new Set<ThinkingListener>();
  private _activeCount = 0;
  private _timers = new Set<ReturnType<typeof setTimeout>>();
  private _defaultDelay: number;

  constructor(defaultDelay?: number) {
    this._defaultDelay = defaultDelay ?? environment.thinkingDelayMs;
  }

  // ── Public API ─────────────────────────────────────────────────────

  /** Whether at least one tracked call has passed its delay threshold. */
  get isThinking(): boolean {
    return this._activeCount > 0;
  }

  /** Change the default delay for future `track()` calls. */
  setDefaultDelay(ms: number): void {
    this._defaultDelay = ms;
  }

  /** Subscribe to thinking-state changes. Returns an unsubscribe function. */
  subscribe(listener: ThinkingListener): () => void {
    this._listeners.add(listener);
    return () => {
      this._listeners.delete(listener);
    };
  }

  /**
   * Track a promise. After `delayMs` (default: `environment.thinkingDelayMs`),
   * sets thinking=true if the promise is still pending. Clears on
   * resolve/reject and propagates the result or error.
   */
  track<T>(promise: Promise<T>, options?: TrackOptions): Promise<T> {
    const delayMs = options?.delayMs ?? this._defaultDelay;
    let showed = false;

    const timer = setTimeout(() => {
      this._timers.delete(timer);
      showed = true;
      this._activeCount += 1;
      if (this._activeCount === 1) {
        this._notify(true);
      }
    }, delayMs);

    this._timers.add(timer);

    const cleanup = () => {
      clearTimeout(timer);
      this._timers.delete(timer);
      if (showed) {
        this._activeCount = Math.max(0, this._activeCount - 1);
        if (this._activeCount === 0) {
          this._notify(false);
        }
      }
    };

    return promise.then(
      (value) => {
        cleanup();
        return value;
      },
      (error) => {
        cleanup();
        throw error;
      },
    );
  }

  /**
   * Cancel all pending timers and immediately hide the indicator.
   * Useful when the user navigates away or explicitly cancels.
   */
  cancelAll(): void {
    for (const timer of this._timers) {
      clearTimeout(timer);
    }
    this._timers.clear();
    if (this._activeCount > 0) {
      this._activeCount = 0;
      this._notify(false);
    }
  }

  // ── Internal ───────────────────────────────────────────────────────

  private _notify(isThinking: boolean): void {
    for (const listener of this._listeners) {
      listener(isThinking);
    }
  }
}

// ── Singleton ──────────────────────────────────────────────────────────

/** Shared app-wide instance. Import this in React context or service layers. */
export const thinkingIndicator = new ThinkingIndicatorService();
