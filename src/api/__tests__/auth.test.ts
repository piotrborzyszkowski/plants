jest.mock('../config', () => ({
  apiConfig: {
    baseUrl: 'https://api.test/plants',
    cognito: { region: 'eu-north-1', userPoolId: 'pool-1', clientId: 'client-123' },
    timeoutMs: 15_000,
    aiTimeoutMs: 90_000,
    locale: 'en',
    devBearerToken: null,
  },
}));

import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import type * as AuthModule from '../auth';
import type { ApiError } from '../errors';

const secure = SecureStore as unknown as {
  isAvailableAsync: jest.Mock;
  __reset: () => void;
};

const fetchMock = jest.fn();
global.fetch = fetchMock as unknown as typeof fetch;

/** Build an unsigned JWT whose payload carries `claims`. */
function makeJwt(claims: Record<string, unknown>): string {
  const encode = (value: unknown) =>
    Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode(claims)}.signature`;
}

const ID_TOKEN = makeJwt({ sub: 'user-1', email: 'ada@example.com', name: 'Ada' });

function authResult(overrides: Record<string, unknown> = {}) {
  return {
    AuthenticationResult: {
      AccessToken: 'access-1',
      IdToken: ID_TOKEN,
      RefreshToken: 'refresh-1',
      ExpiresIn: 3600,
      ...overrides,
    },
  };
}

function jsonResponse(body: unknown, ok = true): Response {
  return { ok, status: ok ? 200 : 400, json: async () => body } as unknown as Response;
}

/** Fresh module registry per test — `auth` caches the session in memory. */
let auth: typeof AuthModule;
let config: { devBearerToken: string | null; cognito: { clientId: string } };

beforeEach(async () => {
  secure.__reset();
  await AsyncStorage.clear();
  jest.clearAllMocks();
  secure.isAvailableAsync.mockResolvedValue(true);

  jest.resetModules();
  config = require('../config').apiConfig;
  auth = require('../auth');
});

/** Body of the nth fetch call. */
function requestBody(index = 0): Record<string, unknown> {
  return JSON.parse(fetchMock.mock.calls[index][1].body);
}

function target(index = 0): string {
  return fetchMock.mock.calls[index][1].headers['X-Amz-Target'];
}

// ── Registration ───────────────────────────────────────────────────

describe('signUp', () => {
  it('registers with the email as username and reports the emailed code', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        UserConfirmed: false,
        CodeDeliveryDetails: { Destination: 'a***@example.com' },
      }),
    );

    const result = await auth.signUp('  Ada@Example.com ', 'Hunter2xy', 'Ada');

    expect(target()).toBe('AWSCognitoIdentityProviderService.SignUp');
    expect(requestBody()).toMatchObject({
      Username: 'ada@example.com',
      Password: 'Hunter2xy',
      UserAttributes: [
        { Name: 'email', Value: 'ada@example.com' },
        { Name: 'name', Value: 'Ada' },
      ],
    });
    expect(result).toEqual({
      userConfirmed: false,
      codeDeliveredTo: 'a***@example.com',
    });
  });

  it('omits the name attribute when it is blank', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ UserConfirmed: false }));

    await auth.signUp('ada@example.com', 'Hunter2xy', '   ');

    expect(requestBody().UserAttributes).toEqual([
      { Name: 'email', Value: 'ada@example.com' },
    ]);
  });

  it('reports an auto-confirming pool so the caller can skip the code step', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ UserConfirmed: true }));

    await expect(auth.signUp('ada@example.com', 'Hunter2xy')).resolves.toEqual({
      userConfirmed: true,
      codeDeliveredTo: undefined,
    });
  });

  it('defaults to unconfirmed when the pool omits the flag', async () => {
    fetchMock.mockResolvedValue(jsonResponse({}));
    await expect(auth.signUp('a@b.c', 'Hunter2xy')).resolves.toMatchObject({
      userConfirmed: false,
    });
  });

  it('surfaces an existing account as a 409', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ __type: 'UsernameExistsException' }, false),
    );

    await expect(auth.signUp('a@b.c', 'Hunter2xy')).rejects.toMatchObject({
      status: 409,
      code: 'UsernameExistsException',
    });
  });
});

describe('confirmSignUp', () => {
  it('sends the normalised email and a trimmed code', async () => {
    fetchMock.mockResolvedValue(jsonResponse({}));

    await auth.confirmSignUp(' Ada@Example.com ', ' 123456 ');

    expect(target()).toBe('AWSCognitoIdentityProviderService.ConfirmSignUp');
    expect(requestBody()).toMatchObject({
      Username: 'ada@example.com',
      ConfirmationCode: '123456',
    });
  });

  it('propagates a wrong code', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ __type: 'CodeMismatchException' }, false),
    );
    await expect(auth.confirmSignUp('a@b.c', '000000')).rejects.toMatchObject({
      code: 'CodeMismatchException',
    });
  });
});

describe('resendConfirmationCode', () => {
  it('returns the masked destination', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ CodeDeliveryDetails: { Destination: 'a***@example.com' } }),
    );

    await expect(auth.resendConfirmationCode('Ada@Example.com')).resolves.toBe(
      'a***@example.com',
    );
    expect(requestBody().Username).toBe('ada@example.com');
  });

  it('resolves undefined when the pool reports no delivery details', async () => {
    fetchMock.mockResolvedValue(jsonResponse({}));
    await expect(auth.resendConfirmationCode('a@b.c')).resolves.toBeUndefined();
  });
});

// ── Password reset ─────────────────────────────────────────────────

describe('password reset', () => {
  it('starts a reset and returns where the code went', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ CodeDeliveryDetails: { Destination: 'a***@example.com' } }),
    );

    await expect(auth.forgotPassword('Ada@Example.com')).resolves.toBe(
      'a***@example.com',
    );
    expect(target()).toBe('AWSCognitoIdentityProviderService.ForgotPassword');
  });

  it('finishes a reset with code and new password', async () => {
    fetchMock.mockResolvedValue(jsonResponse({}));

    await auth.confirmForgotPassword('Ada@Example.com', ' 123456 ', 'Hunter3xy');

    expect(target()).toBe('AWSCognitoIdentityProviderService.ConfirmForgotPassword');
    expect(requestBody()).toMatchObject({
      Username: 'ada@example.com',
      ConfirmationCode: '123456',
      Password: 'Hunter3xy',
    });
  });
});

// ── Sign-in and session ────────────────────────────────────────────

describe('signIn', () => {
  it('stores the token triple and returns the identity', async () => {
    fetchMock.mockResolvedValue(jsonResponse(authResult()));

    const identity = await auth.signIn('Ada@Example.com', 'Hunter2xy');

    expect(requestBody()).toMatchObject({
      AuthFlow: 'USER_PASSWORD_AUTH',
      AuthParameters: { USERNAME: 'ada@example.com', PASSWORD: 'Hunter2xy' },
    });
    expect(identity).toEqual({ id: 'user-1', email: 'ada@example.com', name: 'Ada' });
    await expect(auth.getAccessToken()).resolves.toBe('access-1');
  });

  it('persists the session so a later read finds it', async () => {
    fetchMock.mockResolvedValue(jsonResponse(authResult()));
    await auth.signIn('ada@example.com', 'Hunter2xy');

    jest.resetModules();
    const reloaded = require('../auth') as typeof AuthModule;
    await expect(reloaded.isSignedIn()).resolves.toBe(true);
    await expect(reloaded.getIdentity()).resolves.toMatchObject({ id: 'user-1' });
  });

  it('reports an unconfirmed account with a branchable code', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ __type: 'UserNotConfirmedException' }, false),
    );

    const error = (await auth
      .signIn('a@b.c', 'Hunter2xy')
      .catch((e) => e)) as ApiError;
    expect(error.code).toBe('UserNotConfirmedException');
    expect(error.status).toBe(403);
  });

  it('rejects an unsupported challenge rather than silently failing', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ ChallengeName: 'NEW_PASSWORD_REQUIRED' }));

    const error = (await auth
      .signIn('a@b.c', 'Hunter2xy')
      .catch((e) => e)) as ApiError;
    expect(error.status).toBe(401);
    expect(error.message).toMatch(/NEW_PASSWORD_REQUIRED/);
    expect(error.code).toBe('NEW_PASSWORD_REQUIRED');
  });

  it('returns a null identity when the pool sends no id token', async () => {
    fetchMock.mockResolvedValue(jsonResponse(authResult({ IdToken: undefined })));
    await expect(auth.signIn('a@b.c', 'Hunter2xy')).resolves.toBeNull();
  });
});

describe('getIdentity', () => {
  async function signInWithIdToken(idToken: string) {
    fetchMock.mockResolvedValue(jsonResponse(authResult({ IdToken: idToken })));
    await auth.signIn('a@b.c', 'Hunter2xy');
  }

  it('is null when signed out', async () => {
    await expect(auth.getIdentity()).resolves.toBeNull();
  });

  it('omits the name when the pool has none', async () => {
    await signInWithIdToken(makeJwt({ sub: 'u', email: 'a@b.c' }));
    await expect(auth.getIdentity()).resolves.toEqual({
      id: 'u',
      email: 'a@b.c',
      name: undefined,
    });
  });

  it('decodes non-ASCII names correctly', async () => {
    await signInWithIdToken(
      makeJwt({ sub: 'u', email: 'a@b.c', name: 'Zoë Šimek 🌿' }),
    );
    await expect(auth.getIdentity()).resolves.toMatchObject({
      name: 'Zoë Šimek 🌿',
    });
  });

  it('is null when the token is malformed', async () => {
    await signInWithIdToken('not-a-jwt');
    await expect(auth.getIdentity()).resolves.toBeNull();
  });

  it('is null when required claims are missing', async () => {
    await signInWithIdToken(makeJwt({ sub: 'u' }));
    await expect(auth.getIdentity()).resolves.toBeNull();
  });
});

describe('getAccessToken', () => {
  it('is null when signed out', async () => {
    await expect(auth.getAccessToken()).resolves.toBeNull();
  });

  it('returns the stored token while it is still fresh', async () => {
    fetchMock.mockResolvedValue(jsonResponse(authResult()));
    await auth.signIn('a@b.c', 'Hunter2xy');
    fetchMock.mockClear();

    await expect(auth.getAccessToken()).resolves.toBe('access-1');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refreshes when the token is inside the expiry margin', async () => {
    // 30 s of life left, against a 60 s margin.
    fetchMock.mockResolvedValue(jsonResponse(authResult({ ExpiresIn: 30 })));
    await auth.signIn('a@b.c', 'Hunter2xy');

    fetchMock.mockClear();
    fetchMock.mockResolvedValue(
      jsonResponse(authResult({ AccessToken: 'access-2', RefreshToken: undefined })),
    );

    await expect(auth.getAccessToken()).resolves.toBe('access-2');
    expect(requestBody()).toMatchObject({
      AuthFlow: 'REFRESH_TOKEN_AUTH',
      AuthParameters: { REFRESH_TOKEN: 'refresh-1' },
    });
  });

  it('keeps the original refresh token, which the refresh flow does not return', async () => {
    fetchMock.mockResolvedValue(jsonResponse(authResult({ ExpiresIn: 30 })));
    await auth.signIn('a@b.c', 'Hunter2xy');
    fetchMock.mockResolvedValue(
      jsonResponse(authResult({ AccessToken: 'access-2', RefreshToken: undefined, ExpiresIn: 30 })),
    );

    await auth.getAccessToken();
    fetchMock.mockClear();
    await auth.getAccessToken();

    expect(requestBody().AuthParameters).toMatchObject({ REFRESH_TOKEN: 'refresh-1' });
  });

  it('deduplicates concurrent refreshes', async () => {
    fetchMock.mockResolvedValue(jsonResponse(authResult({ ExpiresIn: 30 })));
    await auth.signIn('a@b.c', 'Hunter2xy');

    fetchMock.mockClear();
    fetchMock.mockResolvedValue(jsonResponse(authResult({ AccessToken: 'access-2' })));

    const [a, b, c] = await Promise.all([
      auth.getAccessToken(),
      auth.getAccessToken(),
      auth.getAccessToken(),
    ]);

    expect([a, b, c]).toEqual(['access-2', 'access-2', 'access-2']);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('drops the session when Cognito rejects the refresh token', async () => {
    fetchMock.mockResolvedValue(jsonResponse(authResult({ ExpiresIn: 30 })));
    await auth.signIn('a@b.c', 'Hunter2xy');

    fetchMock.mockResolvedValue(
      jsonResponse({ __type: 'NotAuthorizedException' }, false),
    );

    await expect(auth.getAccessToken()).resolves.toBeNull();
    await expect(auth.isSignedIn()).resolves.toBe(false);
  });

  it('keeps the session when a refresh fails on the network', async () => {
    fetchMock.mockResolvedValue(jsonResponse(authResult({ ExpiresIn: 30 })));
    await auth.signIn('a@b.c', 'Hunter2xy');

    fetchMock.mockRejectedValue(new TypeError('offline'));

    await expect(auth.getAccessToken()).resolves.toBeNull();
    // A network blip must not sign the user out.
    await expect(auth.isSignedIn()).resolves.toBe(true);
  });

  it('cannot refresh without a refresh token', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(authResult({ ExpiresIn: 30, RefreshToken: undefined })),
    );
    await auth.signIn('a@b.c', 'Hunter2xy');
    fetchMock.mockClear();

    await expect(auth.getAccessToken()).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('prefers the dev bearer token over any stored session', async () => {
    config.devBearerToken = 'dev-token';
    await expect(auth.getAccessToken()).resolves.toBe('dev-token');
    await expect(auth.isSignedIn()).resolves.toBe(true);
  });
});

describe('refreshAccessToken', () => {
  it('refreshes even when the current token is still fresh', async () => {
    fetchMock.mockResolvedValue(jsonResponse(authResult()));
    await auth.signIn('a@b.c', 'Hunter2xy');

    fetchMock.mockClear();
    fetchMock.mockResolvedValue(jsonResponse(authResult({ AccessToken: 'access-2' })));

    await expect(auth.refreshAccessToken()).resolves.toBe('access-2');
    expect(requestBody()).toMatchObject({ AuthFlow: 'REFRESH_TOKEN_AUTH' });
  });

  it('is null when there is no session', async () => {
    await expect(auth.refreshAccessToken()).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('does not try to refresh a dev bearer token', async () => {
    config.devBearerToken = 'dev-token';
    await expect(auth.refreshAccessToken()).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('setTokenProvider', () => {
  it('takes over token minting entirely', async () => {
    const provider = jest.fn().mockResolvedValue('external-token');
    auth.setTokenProvider(provider);

    await expect(auth.getAccessToken()).resolves.toBe('external-token');
    await expect(auth.refreshAccessToken()).resolves.toBe('external-token');
    await expect(auth.isSignedIn()).resolves.toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reports signed out when the provider has no token', async () => {
    auth.setTokenProvider(jest.fn().mockResolvedValue(null));
    await expect(auth.isSignedIn()).resolves.toBe(false);
  });

  it('restores the built-in flow when cleared', async () => {
    auth.setTokenProvider(jest.fn().mockResolvedValue('external-token'));
    auth.setTokenProvider(null);
    await expect(auth.getAccessToken()).resolves.toBeNull();
  });
});

describe('signOut', () => {
  it('revokes the refresh token and clears the session', async () => {
    fetchMock.mockResolvedValue(jsonResponse(authResult()));
    await auth.signIn('a@b.c', 'Hunter2xy');
    fetchMock.mockClear();
    fetchMock.mockResolvedValue(jsonResponse({}));

    await auth.signOut();

    expect(target()).toBe('AWSCognitoIdentityProviderService.RevokeToken');
    expect(requestBody()).toMatchObject({ Token: 'refresh-1' });
    await expect(auth.isSignedIn()).resolves.toBe(false);
    await expect(auth.getIdentity()).resolves.toBeNull();
  });

  it('clears locally even when revocation fails offline', async () => {
    fetchMock.mockResolvedValue(jsonResponse(authResult()));
    await auth.signIn('a@b.c', 'Hunter2xy');
    fetchMock.mockRejectedValue(new TypeError('offline'));

    await expect(auth.signOut()).resolves.toBeUndefined();
    await expect(auth.isSignedIn()).resolves.toBe(false);
  });

  it('is a no-op call-wise when there is nothing to revoke', async () => {
    await auth.signOut();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('isCognitoConfigured', () => {
  it('re-exports the transport probe', () => {
    expect(auth.isCognitoConfigured()).toBe(true);
    config.cognito.clientId = '';
    expect(auth.isCognitoConfigured()).toBe(false);
  });
});
