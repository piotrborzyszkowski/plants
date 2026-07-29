// The factory must build the config itself: `jest.mock` is hoisted above
// the imports, so it cannot close over a `const` declared in this file.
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

import { apiConfig } from '../config';
import {
  cognitoRequest,
  isCognitoConfigured,
  normaliseUsername,
} from '../cognitoClient';
import { ApiError } from '../errors';

/** The mocked config object, mutable so tests can vary it. */
const mockConfig = apiConfig as {
  cognito: { region: string; userPoolId: string; clientId: string };
  timeoutMs: number;
  devBearerToken: string | null;
};

const fetchMock = jest.fn();
global.fetch = fetchMock as unknown as typeof fetch;

function jsonResponse(body: unknown, ok = true, status = ok ? 200 : 400): Response {
  return {
    ok,
    status,
    json: async () => body,
  } as unknown as Response;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockConfig.cognito.clientId = 'client-123';
  mockConfig.cognito.region = 'eu-north-1';
});

describe('isCognitoConfigured', () => {
  it('is true only when a client id is present', () => {
    expect(isCognitoConfigured()).toBe(true);
    mockConfig.cognito.clientId = '';
    expect(isCognitoConfigured()).toBe(false);
  });
});

describe('normaliseUsername', () => {
  it('trims and lower-cases so casing cannot fork an account', () => {
    expect(normaliseUsername('  Ada@Example.COM ')).toBe('ada@example.com');
  });
});

describe('cognitoRequest', () => {
  it('posts to the regional IdP endpoint with the operation header', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ UserConfirmed: false }));

    await cognitoRequest('SignUp', { Username: 'a@b.c' });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://cognito-idp.eu-north-1.amazonaws.com/');
    expect(init.method).toBe('POST');
    expect(init.headers['X-Amz-Target']).toBe(
      'AWSCognitoIdentityProviderService.SignUp',
    );
    expect(init.headers['Content-Type']).toBe('application/x-amz-json-1.1');
  });

  it('injects the configured client id into every body', async () => {
    fetchMock.mockResolvedValue(jsonResponse({}));

    await cognitoRequest('ForgotPassword', { Username: 'a@b.c' });

    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      ClientId: 'client-123',
      Username: 'a@b.c',
    });
  });

  it('resolves with the parsed payload', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ CodeDeliveryDetails: { Destination: 'a***@b.c' } }),
    );

    await expect(cognitoRequest('ResendConfirmationCode', {})).resolves.toEqual({
      CodeDeliveryDetails: { Destination: 'a***@b.c' },
    });
  });

  it('fails clearly when the build has no Cognito configured', async () => {
    mockConfig.cognito.clientId = '';

    await expect(cognitoRequest('SignUp', {})).rejects.toMatchObject({
      status: 401,
      code: 'NotConfigured',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reports a network failure as status 0 without leaking the cause', async () => {
    fetchMock.mockRejectedValue(new TypeError('Network request failed'));

    const error = (await cognitoRequest('SignUp', {}).catch((e) => e)) as ApiError;
    expect(error.status).toBe(0);
    expect(error.message).toMatch(/Could not reach the authentication service/);
  });

  it('flags a timeout distinctly from a network failure', async () => {
    fetchMock.mockImplementation((_url: string, init: RequestInit) => {
      // Simulate the abort controller firing.
      Object.defineProperty(init.signal, 'aborted', { value: true });
      return Promise.reject(new Error('Aborted'));
    });

    const error = (await cognitoRequest('SignUp', {}).catch((e) => e)) as ApiError;
    expect(error.isTimeout).toBe(true);
    expect(error.status).toBe(0);
  });
});

describe('error mapping', () => {
  async function failWith(type: string, message = 'from cognito'): Promise<ApiError> {
    fetchMock.mockResolvedValue(jsonResponse({ __type: type, message }, false));
    return cognitoRequest('InitiateAuth', {}).catch((e) => e) as Promise<ApiError>;
  }

  it.each([
    ['NotAuthorizedException', 401, 'Incorrect email or password.'],
    ['UserNotFoundException', 401, 'Incorrect email or password.'],
    ['UserNotConfirmedException', 403, 'Your email address is not confirmed yet.'],
    [
      'UsernameExistsException',
      409,
      'An account with this email already exists. Try signing in instead.',
    ],
    ['CodeMismatchException', 400, "That code isn't right. Please check it and try again."],
    ['ExpiredCodeException', 400, 'That code has expired. Request a new one.'],
    ['LimitExceededException', 429, 'Too many attempts. Please wait a moment and try again.'],
    ['TooManyRequestsException', 429, 'Too many attempts. Please wait a moment and try again.'],
    ['CodeDeliveryFailureException', 502, "We couldn't send the code to that address."],
  ])('maps %s to %i', async (type, status, message) => {
    const error = await failWith(type);
    expect(error.status).toBe(status);
    expect(error.message).toBe(message);
    expect(error.code).toBe(type);
  });

  it('does not distinguish a missing account from a wrong password', async () => {
    // The pool suppresses user-existence errors; the client must not
    // reintroduce the distinction in its copy.
    const missing = await failWith('UserNotFoundException');
    const wrong = await failWith('NotAuthorizedException');
    expect(missing.message).toBe(wrong.message);
  });

  it('passes through Cognito’s own text for password-policy failures', async () => {
    const error = await failWith(
      'InvalidPasswordException',
      'Password did not conform with policy: must have numeric characters',
    );
    expect(error.status).toBe(400);
    expect(error.message).toBe(
      'Password did not conform with policy: must have numeric characters',
    );
  });

  it('strips the AWS namespace prefix from the exception name', async () => {
    const error = await failWith(
      'com.amazonaws.cognito.identity.model#UsernameExistsException',
    );
    expect(error.code).toBe('UsernameExistsException');
    expect(error.status).toBe(409);
  });

  it('normalises an unverified-email reset refusal to UserNotConfirmed', async () => {
    // ForgotPassword on a never-confirmed account arrives as a generic
    // InvalidParameterException. Callers need it to look like what it is
    // so one branch can handle both entry points.
    const error = await failWith(
      'InvalidParameterException',
      'Cannot reset password for the user as there is no registered/verified email or phone_number',
    );
    expect(error.code).toBe('UserNotConfirmedException');
    expect(error.status).toBe(403);
    expect(error.message).toBe('Your email address is not confirmed yet.');
  });

  it('leaves ordinary bad input as InvalidParameterException', async () => {
    const error = await failWith(
      'InvalidParameterException',
      "1 validation error detected: Value at 'password' failed to satisfy constraint",
    );
    expect(error.code).toBe('InvalidParameterException');
    expect(error.status).toBe(400);
  });

  it('falls back to the server message for unrecognised exceptions', async () => {
    const error = await failWith('SomeBrandNewException', 'something specific');
    expect(error.status).toBe(400);
    expect(error.message).toBe('something specific');
    expect(error.code).toBe('SomeBrandNewException');
  });

  it('still produces a message when the body is empty', async () => {
    fetchMock.mockResolvedValue(jsonResponse({}, false));
    const error = (await cognitoRequest('SignUp', {}).catch((e) => e)) as ApiError;
    expect(error.message).toBe('Authentication failed.');
  });

  it('survives a non-JSON error body', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => {
        throw new SyntaxError('Unexpected token');
      },
    } as unknown as Response);

    const error = (await cognitoRequest('SignUp', {}).catch((e) => e)) as ApiError;
    expect(error).toBeInstanceOf(ApiError);
    expect(error.message).toBe('Authentication failed.');
  });

  it('falls back to a policy-safe message when InvalidPassword has no text', async () => {
    const error = await failWith('InvalidPasswordException', '');
    expect(error.message).toBe('That password does not meet the requirements.');
  });
});
