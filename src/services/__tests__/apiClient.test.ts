jest.mock('../../config', () => ({
  __esModule: true,
  environment: {
    api: {
      baseUrl: 'https://billing.test',
      billing: {
        subscription: '/v1/billing/subscription',
        subscribe: '/v1/billing/subscribe',
        cancel: '/v1/billing/cancel',
      },
    },
  },
}));

import {
  apiFetch,
  setAuthToken,
  getAuthToken,
  setAuthTokenProvider,
  setOnUnauthorized,
  setOnEntitlementRequired,
  ApiError,
} from '../apiClient';
import { environment } from '../../config';

const fetchMock = jest.fn();
global.fetch = fetchMock as unknown as typeof fetch;

function response(status: number, body: unknown = null): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => (body === null ? '' : JSON.stringify(body)),
  } as unknown as Response;
}

beforeEach(() => {
  jest.clearAllMocks();
  setAuthToken(null);
  setAuthTokenProvider(null);
  setOnUnauthorized(null);
  setOnEntitlementRequired(null);
  fetchMock.mockResolvedValue(response(200, { ok: true }));
});

describe('token attachment', () => {
  it('sends no Authorization header when signed out', async () => {
    await apiFetch('/v1/thing');
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBeUndefined();
  });

  it('uses the static token when one is set', async () => {
    setAuthToken('static-token');
    expect(getAuthToken()).toBe('static-token');

    await apiFetch('/v1/thing');
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer static-token');
  });

  it('prefers a registered provider over the static token', async () => {
    setAuthToken('static-token');
    setAuthTokenProvider(async () => 'provider-token');

    await apiFetch('/v1/thing');
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe(
      'Bearer provider-token',
    );
  });

  it('asks the provider on every call, so a rotated token is picked up', async () => {
    const provider = jest
      .fn()
      .mockResolvedValueOnce('token-1')
      .mockResolvedValueOnce('token-2');
    setAuthTokenProvider(provider);

    await apiFetch('/v1/thing');
    await apiFetch('/v1/thing');

    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer token-1');
    expect(fetchMock.mock.calls[1][1].headers.Authorization).toBe('Bearer token-2');
  });

  it('sends the request unauthenticated when the provider fails', async () => {
    setAuthTokenProvider(async () => {
      throw new Error('keychain locked');
    });

    await apiFetch('/v1/thing');
    // The server is the authority: it will answer 401, which is the same
    // path an expired token takes.
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBeUndefined();
  });

  it('falls back to the static token once the provider is cleared', async () => {
    setAuthToken('static-token');
    setAuthTokenProvider(async () => 'provider-token');
    setAuthTokenProvider(null);

    await apiFetch('/v1/thing');
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer static-token');
  });
});

describe('request shaping', () => {
  it('defaults to GET with no body', async () => {
    await apiFetch('/v1/thing');
    const [, init] = fetchMock.mock.calls[0];
    expect(init.method).toBe('GET');
    expect(init.body).toBeUndefined();
    expect(init.headers['Content-Type']).toBeUndefined();
  });

  it('serialises a body and sets the content type', async () => {
    await apiFetch('/v1/thing', { method: 'POST', body: { a: 1 } });
    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(init.body)).toEqual({ a: 1 });
  });

  it('merges extra headers over the defaults', async () => {
    await apiFetch('/v1/thing', { headers: { Accept: 'text/plain' } });
    expect(fetchMock.mock.calls[0][1].headers.Accept).toBe('text/plain');
  });
});

describe('error handling', () => {
  it('reports a network failure as status 0', async () => {
    fetchMock.mockRejectedValue(new TypeError('offline'));

    const error = (await apiFetch('/v1/thing').catch((e) => e)) as ApiError;
    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(0);
  });

  it('calls the unauthorized handler on 401 and throws', async () => {
    const onUnauthorized = jest.fn();
    setOnUnauthorized(onUnauthorized);
    fetchMock.mockResolvedValue(response(401));

    await expect(apiFetch('/v1/thing')).rejects.toMatchObject({ status: 401 });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('recognises the entitlement 403 by its message', async () => {
    const onEntitlement = jest.fn();
    setOnEntitlementRequired(onEntitlement);
    fetchMock.mockResolvedValue(
      response(403, { error: 'Not entitled to this product', required: 'plants' }),
    );

    await expect(apiFetch('/v1/thing')).rejects.toMatchObject({ status: 403 });
    expect(onEntitlement).toHaveBeenCalledTimes(1);
  });

  it('recognises an entitlement 403 by the required field alone', async () => {
    // Guards against a reworded message slipping through as a generic error.
    const onEntitlement = jest.fn();
    setOnEntitlementRequired(onEntitlement);
    fetchMock.mockResolvedValue(
      response(403, { error: 'Subscription needed', required: 'chores' }),
    );

    await expect(apiFetch('/v1/thing')).rejects.toMatchObject({ status: 403 });
    expect(onEntitlement).toHaveBeenCalled();
  });

  it('leaves an unrelated 403 to the generic path', async () => {
    const onEntitlement = jest.fn();
    setOnEntitlementRequired(onEntitlement);
    fetchMock.mockResolvedValue(response(403, { error: 'Forbidden' }));

    await expect(apiFetch('/v1/thing')).rejects.toMatchObject({ status: 403 });
    expect(onEntitlement).not.toHaveBeenCalled();
  });

  it('surfaces the server message on other failures', async () => {
    fetchMock.mockResolvedValue(response(422, { error: 'unprocessable' }));
    await expect(apiFetch('/v1/thing')).rejects.toThrow('unprocessable');
  });

  it('prefers message over error when both are present', async () => {
    fetchMock.mockResolvedValue(response(400, { message: 'nicer', error: 'raw' }));
    await expect(apiFetch('/v1/thing')).rejects.toThrow('nicer');
  });

  it('falls back to the status when the body says nothing', async () => {
    fetchMock.mockResolvedValue(response(500));
    await expect(apiFetch('/v1/thing')).rejects.toThrow('Request failed (500).');
  });
});

describe('response parsing', () => {
  it('returns the parsed JSON body', async () => {
    fetchMock.mockResolvedValue(response(200, { id: 'x' }));
    await expect(apiFetch('/v1/thing')).resolves.toEqual({ id: 'x' });
  });

  it('returns null for an empty body (204)', async () => {
    fetchMock.mockResolvedValue(response(204));
    await expect(apiFetch('/v1/thing')).resolves.toBeNull();
  });

  it('passes through a non-JSON body as text', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => 'plain text',
    } as unknown as Response);

    await expect(apiFetch('/v1/thing')).resolves.toBe('plain text');
  });
});

describe('unconfigured base URL', () => {
  /**
   * There is no simulated billing backend to fall back to, so a build
   * that never set EXPO_PUBLIC_BILLING_API_BASE_URL must fail the call
   * outright rather than post to a relative or placeholder host.
   */
  it('fails the call instead of sending it somewhere arbitrary', async () => {
    const configured = environment.api.baseUrl;
    (environment.api as { baseUrl: string }).baseUrl = '';

    try {
      await expect(apiFetch('/v1/thing')).rejects.toThrow(/not configured/i);
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      (environment.api as { baseUrl: string }).baseUrl = configured;
    }
  });
});
