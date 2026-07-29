import { describeSuggestionError } from '../aiErrors';
import { ApiError } from '../../api';

describe('describeSuggestionError', () => {
  it('falls back for a non-ApiError', () => {
    expect(describeSuggestionError(new Error('kaboom'))).toMatch(
      /Couldn't get suggestions/,
    );
    expect(describeSuggestionError(undefined)).toMatch(/Couldn't get suggestions/);
  });

  it('uses the caller’s fallback when given one', () => {
    expect(describeSuggestionError(new Error('x'), 'Nope.')).toBe('Nope.');
  });

  it('passes through copy this app wrote itself', () => {
    const error = new ApiError(400, "Couldn't read this photo (image/heic).", {
      code: 'UnreadablePhoto',
    });
    expect(describeSuggestionError(error)).toBe("Couldn't read this photo (image/heic).");
  });

  it('names the daily limit when the server reports one', () => {
    const error = new ApiError(429, 'Daily limit reached', { used: 20, limit: 20 });
    expect(describeSuggestionError(error)).toBe(
      "You've used all 20 AI checks for today. They reset tomorrow.",
    );
  });

  it('still explains the quota without a limit', () => {
    expect(describeSuggestionError(new ApiError(429, 'Daily limit reached'))).toMatch(
      /used all your AI checks/,
    );
  });

  it('explains an entitlement refusal', () => {
    const error = new ApiError(403, 'Not entitled to this product', {
      required: 'plants',
    });
    expect(describeSuggestionError(error)).toMatch(/Plantera Premium/);
  });

  it('explains an expired session', () => {
    expect(describeSuggestionError(new ApiError(401, 'Invalid or expired token'))).toMatch(
      /sign in again/,
    );
  });

  it('suggests a different photo when the model refuses', () => {
    expect(describeSuggestionError(new ApiError(422, 'refused'))).toMatch(
      /clearer photo/,
    );
  });

  it('explains a payload that is too large', () => {
    expect(describeSuggestionError(new ApiError(413, 'too big'))).toMatch(/too large/);
  });

  it('distinguishes a timeout from being offline', () => {
    const timeout = describeSuggestionError(
      new ApiError(0, 'timed out', { isTimeout: true }),
    );
    const offline = describeSuggestionError(new ApiError(0, 'network down'));
    expect(timeout).toMatch(/took too long/);
    expect(offline).toMatch(/Couldn't reach Plantera/);
    expect(timeout).not.toBe(offline);
  });

  it('never leaks a raw server message for an unrecognised failure', () => {
    // The whole point: backend prose must not reach the screen.
    const error = new ApiError(500, 'NullPointerException at com.plantera.Foo');
    expect(describeSuggestionError(error)).toBe(
      "Couldn't get suggestions right now. Please try again.",
    );
  });

  it('does not pass through a message for an unknown code', () => {
    const error = new ApiError(400, 'internal validation blah', {
      code: 'SomethingElse',
    });
    expect(describeSuggestionError(error)).toMatch(/Couldn't get suggestions/);
  });
});
