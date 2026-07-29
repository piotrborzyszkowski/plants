/**
 * User-facing copy for a failed AI call.
 *
 * The AI endpoints fail in ways the user can often act on — a quota that
 * resets tomorrow, a photo the model couldn't read, a missing
 * subscription — so each gets its own sentence rather than one shrug of
 * a message.
 *
 * Branching is on `ApiError.status` and `ApiError.code`, never on the
 * server's message text: a raw backend string reaching the screen is how
 * people end up reading "no registered/verified email or phone_number".
 * The only messages passed through are the ones this app wrote itself,
 * identified by code.
 */

import { ApiError } from '../api';

const DEFAULT_MESSAGE = "Couldn't get suggestions right now. Please try again.";

/** Errors this app raises with copy already written for the user. */
const OWN_ERROR_CODES = new Set(['UnreadablePhoto', 'PhotoTooLarge']);

export function describeSuggestionError(
  error: unknown,
  fallback: string = DEFAULT_MESSAGE,
): string {
  if (!(error instanceof ApiError)) return fallback;

  if (error.code && OWN_ERROR_CODES.has(error.code)) {
    return error.message;
  }

  if (error.isQuotaExceeded) {
    return error.limit
      ? `You've used all ${error.limit} AI checks for today. They reset tomorrow.`
      : "You've used all your AI checks for today. They reset tomorrow.";
  }

  if (error.isNotEntitled) {
    return 'AI features need an active Plantera Premium subscription.';
  }

  if (error.isAuthError) {
    return 'Your session expired. Please sign in again to use AI features.';
  }

  if (error.isModelRefusal) {
    return "We couldn't identify a plant from that. Try a clearer photo, or describe it instead.";
  }

  if (error.isPayloadTooLarge) {
    return 'That photo is too large to send. Try taking a new one.';
  }

  if (error.isTimeout) {
    return 'That took too long. Check your connection and try again.';
  }

  if (error.status === 0) {
    return "Couldn't reach Plantera. Check your connection and try again.";
  }

  return fallback;
}
