import { ApiError } from '../errors';

describe('ApiError', () => {
  it('is an Error with a usable name and message', () => {
    const error = new ApiError(400, 'Bad request');
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('ApiError');
    expect(error.message).toBe('Bad request');
    expect(error.status).toBe(400);
  });

  it('defaults the optional fields', () => {
    const error = new ApiError(500, 'Boom');
    expect(error.used).toBeUndefined();
    expect(error.limit).toBeUndefined();
    expect(error.code).toBeUndefined();
    expect(error.required).toBeUndefined();
    expect(error.isTimeout).toBe(false);
  });

  describe('classification', () => {
    it('treats 401 as an auth error', () => {
      expect(new ApiError(401, 'nope').isAuthError).toBe(true);
      expect(new ApiError(403, 'nope').isAuthError).toBe(false);
    });

    it('treats 403 as an entitlement failure and keeps the product', () => {
      const error = new ApiError(403, 'Not entitled to this product', {
        required: 'plants',
      });
      expect(error.isNotEntitled).toBe(true);
      expect(error.required).toBe('plants');
    });

    it('exposes the quota counters on 429', () => {
      const error = new ApiError(429, 'Daily limit reached', { used: 20, limit: 20 });
      expect(error.isQuotaExceeded).toBe(true);
      expect(error.used).toBe(20);
      expect(error.limit).toBe(20);
    });

    it('flags 422 as a model refusal and 413 as too large', () => {
      expect(new ApiError(422, 'refused').isModelRefusal).toBe(true);
      expect(new ApiError(413, 'too big').isPayloadTooLarge).toBe(true);
    });

    it('treats 502 and network failures as retryable, but not 500', () => {
      expect(new ApiError(502, 'bad gateway').isRetryable).toBe(true);
      expect(new ApiError(0, 'offline').isRetryable).toBe(true);
      expect(new ApiError(500, 'server error').isRetryable).toBe(false);
    });

    it('carries the machine-readable auth code', () => {
      const error = new ApiError(403, 'Not confirmed', {
        code: 'UserNotConfirmedException',
      });
      expect(error.code).toBe('UserNotConfirmedException');
    });

    it('marks client-side timeouts', () => {
      const error = new ApiError(0, 'timed out', { isTimeout: true });
      expect(error.isTimeout).toBe(true);
      // Still status 0, but callers must not silently retry a timeout.
      expect(error.isRetryable).toBe(true);
    });

    it('treats status 0 without a timeout as offline, but not a timeout itself', () => {
      expect(new ApiError(0, 'network request failed').isOffline).toBe(true);
      expect(new ApiError(0, 'timed out', { isTimeout: true }).isOffline).toBe(false);
      expect(new ApiError(500, 'server error').isOffline).toBe(false);
    });
  });
});
