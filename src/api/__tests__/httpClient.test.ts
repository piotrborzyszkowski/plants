jest.mock('../config', () => ({
  apiConfig: {
    baseUrl: 'https://api.test/plants',
    cognito: { region: 'eu-north-1', userPoolId: 'p', clientId: 'c' },
    timeoutMs: 15_000,
    aiTimeoutMs: 90_000,
    locale: 'en',
    devBearerToken: null,
  },
}));

jest.mock('../auth', () => ({
  getAccessToken: jest.fn(),
  refreshAccessToken: jest.fn(),
}));

import { getJson, postJson, patchJson } from '../httpClient';
import { getAccessToken, refreshAccessToken } from '../auth';
import { ApiError } from '../errors';

const getAccessTokenMock = getAccessToken as jest.Mock;
const refreshAccessTokenMock = refreshAccessToken as jest.Mock;

const fetchMock = jest.fn();
global.fetch = fetchMock as unknown as typeof fetch;

function ok(body: unknown): Response {
  return { ok: true, status: 200, json: async () => body } as unknown as Response;
}

function fail(status: number, body: unknown = {}): Response {
  return { ok: false, status, json: async () => body } as unknown as Response;
}

beforeEach(() => {
  jest.clearAllMocks();
  getAccessTokenMock.mockResolvedValue('access-token');
  refreshAccessTokenMock.mockResolvedValue(null);
});

describe('request shaping', () => {
  it('appends the path to the configured base URL', async () => {
    fetchMock.mockResolvedValue(ok({}));
    await getJson('/v2/plants');
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.test/plants/v2/plants');
  });

  it('sends JSON with the bearer token', async () => {
    fetchMock.mockResolvedValue(ok({ ok: true }));

    await postJson('/v2/plants', { nickname: 'Fern' });

    const [, init] = fetchMock.mock.calls[0];
    expect(init.method).toBe('POST');
    expect(init.headers['Content-Type']).toBe('application/json');
    expect(init.headers.Authorization).toBe('Bearer access-token');
    expect(JSON.parse(init.body)).toEqual({ nickname: 'Fern' });
  });

  it('sends no body on GET', async () => {
    fetchMock.mockResolvedValue(ok({}));
    await getJson('/v2/areas');
    expect(fetchMock.mock.calls[0][1].body).toBeUndefined();
  });

  it('uses PATCH for patchJson', async () => {
    fetchMock.mockResolvedValue(ok({}));
    await patchJson('/v2/areas/a1', { name: 'Balcony' });
    expect(fetchMock.mock.calls[0][1].method).toBe('PATCH');
  });

  it('omits the header when there is no session', async () => {
    getAccessTokenMock.mockResolvedValue(null);
    fetchMock.mockResolvedValue(ok({}));

    await getJson('/v2/plants');

    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBeUndefined();
  });

  it('does not even ask for a token on a public route', async () => {
    fetchMock.mockResolvedValue(ok({}));

    await getJson('/v2/species', { skipAuth: true });

    expect(getAccessTokenMock).not.toHaveBeenCalled();
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBeUndefined();
  });

  it('honours a per-call timeout override', async () => {
    fetchMock.mockResolvedValue(ok({}));
    await postJson('/v2/ai/identify', {}, { timeoutMs: 90_000 });
    // The signal is what carries the timeout; assert one was attached.
    expect(fetchMock.mock.calls[0][1].signal).toBeDefined();
  });
});

describe('response handling', () => {
  it('resolves with the parsed body', async () => {
    fetchMock.mockResolvedValue(ok({ plantId: 'p1' }));
    await expect(getJson('/v2/plants/p1')).resolves.toEqual({ plantId: 'p1' });
  });

  it('turns the error envelope into an ApiError', async () => {
    fetchMock.mockResolvedValue(fail(400, { error: 'nickname is required' }));

    const error = (await postJson('/v2/plants', {}).catch((e) => e)) as ApiError;
    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(400);
    expect(error.message).toBe('nickname is required');
  });

  it('carries the quota counters off a 429', async () => {
    fetchMock.mockResolvedValue(
      fail(429, { error: 'Daily limit reached', used: 20, limit: 20 }),
    );

    const error = (await postJson('/v2/ai/identify', {}, { retries: 0 }).catch(
      (e) => e,
    )) as ApiError;
    expect(error.isQuotaExceeded).toBe(true);
    expect(error.used).toBe(20);
    expect(error.limit).toBe(20);
  });

  it('carries the required product off the entitlement 403', async () => {
    fetchMock.mockResolvedValue(
      fail(403, { error: 'Not entitled to this product', required: 'plants' }),
    );

    const error = (await getJson('/v2/plants').catch((e) => e)) as ApiError;
    expect(error.isNotEntitled).toBe(true);
    expect(error.required).toBe('plants');
  });

  it('carries the machine-readable code off a 409', async () => {
    fetchMock.mockResolvedValue(
      fail(409, { error: 'Reseed required', code: 'RESEED_REQUIRED' }),
    );

    const error = (await postJson('/v2/sync/checkin', {}, { retries: 0 }).catch(
      (e) => e,
    )) as ApiError;
    expect(error.code).toBe('RESEED_REQUIRED');
  });

  it('falls back to a status message when the body has no error field', async () => {
    fetchMock.mockResolvedValue(fail(500, {}));
    const error = (await getJson('/v2/plants').catch((e) => e)) as ApiError;
    expect(error.message).toBe('Request failed with status 500');
  });

  it('rejects an unparseable success body', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => {
        throw new SyntaxError('bad json');
      },
    } as unknown as Response);

    // retries: 0 keeps the test quick — a body that won't parse reports
    // as status 0, which is retryable, so the default path would sit
    // through the full backoff first.
    const error = (await getJson('/v2/plants', { retries: 0 }).catch(
      (e) => e,
    )) as ApiError;
    expect(error.message).toBe('Invalid JSON in response body');
  });
});

describe('401 refresh and replay', () => {
  it('refreshes once and retries the request', async () => {
    fetchMock
      .mockResolvedValueOnce(fail(401, { error: 'Invalid or expired token' }))
      .mockResolvedValueOnce(ok({ plantId: 'p1' }));
    refreshAccessTokenMock.mockResolvedValue('fresh-token');
    getAccessTokenMock
      .mockResolvedValueOnce('stale-token')
      .mockResolvedValueOnce('fresh-token');

    await expect(getJson('/v2/plants/p1')).resolves.toEqual({ plantId: 'p1' });

    expect(refreshAccessTokenMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][1].headers.Authorization).toBe('Bearer fresh-token');
  });

  it('gives up when the refresh yields nothing', async () => {
    fetchMock.mockResolvedValue(fail(401, { error: 'Invalid or expired token' }));
    refreshAccessTokenMock.mockResolvedValue(null);

    const error = (await getJson('/v2/plants').catch((e) => e)) as ApiError;
    expect(error.isAuthError).toBe(true);
    // One attempt only — no point replaying with the same dead token.
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('retries at most once, even if the replay also 401s', async () => {
    fetchMock.mockResolvedValue(fail(401, { error: 'Invalid or expired token' }));
    refreshAccessTokenMock.mockResolvedValue('fresh-token');

    const error = (await getJson('/v2/plants').catch((e) => e)) as ApiError;
    expect(error.isAuthError).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(refreshAccessTokenMock).toHaveBeenCalledTimes(1);
  });

  it('does not refresh for a public route', async () => {
    fetchMock.mockResolvedValue(fail(401, { error: 'nope' }));

    await expect(getJson('/v2/species', { skipAuth: true })).rejects.toBeInstanceOf(
      ApiError,
    );
    expect(refreshAccessTokenMock).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('survives the refresh call itself throwing', async () => {
    fetchMock.mockResolvedValue(fail(401, { error: 'nope' }));
    refreshAccessTokenMock.mockRejectedValue(new Error('keychain locked'));

    const error = (await getJson('/v2/plants').catch((e) => e)) as ApiError;
    expect(error.isAuthError).toBe(true);
  });

  it('does not replay a POST after a 403', async () => {
    fetchMock.mockResolvedValue(fail(403, { error: 'Not entitled to this product' }));

    await expect(postJson('/v2/plants', {})).rejects.toBeInstanceOf(ApiError);
    expect(refreshAccessTokenMock).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('retry with backoff', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('retries a 502 and succeeds', async () => {
    fetchMock
      .mockResolvedValueOnce(fail(502, { error: 'bad gateway' }))
      .mockResolvedValueOnce(ok({ recovered: true }));

    const promise = getJson('/v2/plants');
    await jest.advanceTimersByTimeAsync(1_000);

    await expect(promise).resolves.toEqual({ recovered: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('gives up after the configured number of retries', async () => {
    fetchMock.mockResolvedValue(fail(502, { error: 'bad gateway' }));

    const promise = getJson('/v2/plants').catch((e) => e) as Promise<ApiError>;
    await jest.advanceTimersByTimeAsync(10_000);

    const error = await promise;
    expect(error.status).toBe(502);
    // Initial attempt plus the default two retries.
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('retries network failures', async () => {
    fetchMock
      .mockRejectedValueOnce(new TypeError('Network request failed'))
      .mockResolvedValueOnce(ok({ recovered: true }));

    const promise = getJson('/v2/plants');
    await jest.advanceTimersByTimeAsync(1_000);

    await expect(promise).resolves.toEqual({ recovered: true });
  });

  it('does not retry when retries is 0', async () => {
    fetchMock.mockResolvedValue(fail(502, { error: 'bad gateway' }));

    await expect(getJson('/health', { retries: 0 })).rejects.toBeInstanceOf(ApiError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('does not retry a client error', async () => {
    fetchMock.mockResolvedValue(fail(400, { error: 'bad input' }));

    await expect(postJson('/v2/plants', {})).rejects.toBeInstanceOf(ApiError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('does not retry a client-side timeout', async () => {
    fetchMock.mockImplementation((_url: string, init: RequestInit) => {
      Object.defineProperty(init.signal, 'aborted', { value: true });
      return Promise.reject(new Error('Aborted'));
    });

    const error = (await getJson('/v2/plants').catch((e) => e)) as ApiError;
    expect(error.isTimeout).toBe(true);
    // Retrying a timeout just multiplies the wait the user already sat through.
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
