import React from 'react';
import { renderHook, waitFor, act } from '@testing-library/react-native';

jest.mock('../../api', () => {
  const { ApiError } = jest.requireActual('../../api/errors');
  return {
    ApiError,
    isCognitoConfigured: jest.fn(() => true),
    getAccessToken: jest.fn(async () => null),
    isSignedIn: jest.fn(async () => false),
    getIdentity: jest.fn(async () => null),
    signIn: jest.fn(),
    signUp: jest.fn(),
    confirmSignUp: jest.fn(async () => undefined),
    resendConfirmationCode: jest.fn(async () => undefined),
    forgotPassword: jest.fn(async () => undefined),
    confirmForgotPassword: jest.fn(async () => undefined),
    signOut: jest.fn(async () => undefined),
  };
});

jest.mock('../../services/authApi', () => ({
  login: jest.fn(),
  register: jest.fn(),
  logout: jest.fn(async () => undefined),
}));

jest.mock('../../services/apiClient', () => ({
  setAuthToken: jest.fn(),
  setAuthTokenProvider: jest.fn(),
  setOnUnauthorized: jest.fn(),
}));

jest.mock('../../storage/authRepository', () => ({
  getStoredSession: jest.fn(async () => null),
  saveSession: jest.fn(async () => undefined),
  clearSession: jest.fn(async () => undefined),
}));

import * as api from '../../api';
import { ApiError } from '../../api';
import * as AuthApi from '../../services/authApi';
import * as apiClient from '../../services/apiClient';
import * as AuthRepo from '../../storage/authRepository';
import { AuthProvider, useAuth, type AuthContextValue } from '../AuthContext';

const identity = { id: 'user-1', email: 'ada@example.com', name: 'Ada' };

/**
 * Render the hook with Cognito either configured or not. The provider
 * reads that flag lazily, so no module surgery is needed — which also
 * keeps the renderer and the component on the same React instance.
 */
async function renderAuth(cognitoConfigured = true) {
  (api.isCognitoConfigured as jest.Mock).mockReturnValue(cognitoConfigured);

  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <AuthProvider>{children}</AuthProvider>
  );
  const view = renderHook(() => useAuth(), { wrapper });
  await waitFor(() => expect(view.result.current.status).not.toBe('restoring'));
  return view.result as { current: AuthContextValue };
}

beforeEach(() => {
  jest.clearAllMocks();

  // `clearAllMocks` wipes call history but keeps implementations, so a
  // `mockRejectedValue` from one test would otherwise leak into the
  // next. Re-establish every default explicitly.
  (api.isSignedIn as jest.Mock).mockResolvedValue(false);
  (api.getIdentity as jest.Mock).mockResolvedValue(null);
  (api.getAccessToken as jest.Mock).mockResolvedValue(null);
  (api.signIn as jest.Mock).mockResolvedValue(identity);
  (api.signUp as jest.Mock).mockResolvedValue({ userConfirmed: false });
  (api.confirmSignUp as jest.Mock).mockResolvedValue(undefined);
  (api.resendConfirmationCode as jest.Mock).mockResolvedValue(undefined);
  (api.forgotPassword as jest.Mock).mockResolvedValue(undefined);
  (api.confirmForgotPassword as jest.Mock).mockResolvedValue(undefined);
  (api.signOut as jest.Mock).mockResolvedValue(undefined);

  (AuthRepo.getStoredSession as jest.Mock).mockResolvedValue(null);
  (AuthRepo.saveSession as jest.Mock).mockResolvedValue(undefined);
  (AuthRepo.clearSession as jest.Mock).mockResolvedValue(undefined);
  (AuthApi.logout as jest.Mock).mockResolvedValue(undefined);
});

// ── Session restore ────────────────────────────────────────────────

describe('restoring on launch', () => {
  it('lands signed out when there is no session', async () => {
    const result = await renderAuth();

    expect(result.current.status).toBe('signedOut');
    expect(result.current.user).toBeNull();
    expect(result.current.isAuthenticated).toBe(false);
  });

  it('restores a Cognito session and its identity', async () => {
    (api.isSignedIn as jest.Mock).mockResolvedValue(true);
    (api.getIdentity as jest.Mock).mockResolvedValue(identity);

    const result = await renderAuth();

    expect(result.current.status).toBe('signedIn');
    expect(result.current.user).toEqual(identity);
  });

  it('registers the token provider before anything can call the API', async () => {
    await renderAuth();
    expect(apiClient.setAuthTokenProvider).toHaveBeenCalledWith(api.getAccessToken);
  });

  it('accepts a dev-bearer session that has no identity claims', async () => {
    (api.isSignedIn as jest.Mock).mockResolvedValue(true);
    (api.getIdentity as jest.Mock).mockResolvedValue(null);

    const result = await renderAuth();

    expect(result.current.status).toBe('signedIn');
    expect(result.current.user).toMatchObject({ id: 'dev-bearer-token' });
  });

  it('falls back to signed out when restore throws', async () => {
    (api.isSignedIn as jest.Mock).mockRejectedValue(new Error('keychain locked'));
    const result = await renderAuth();
    expect(result.current.status).toBe('signedOut');
  });

  it('restores the simulated session when Cognito is not configured', async () => {
    (AuthRepo.getStoredSession as jest.Mock).mockResolvedValue({
      token: 'dev-token-1',
      user: { id: 'local-a', email: 'a@b.c' },
    });

    const result = await renderAuth(false);

    expect(result.current.status).toBe('signedIn');
    expect(apiClient.setAuthToken).toHaveBeenCalledWith('dev-token-1');
    expect(api.isSignedIn).not.toHaveBeenCalled();
  });
});

// ── Registration ───────────────────────────────────────────────────

describe('signUp', () => {
  it('parks at the confirmation step instead of signing in', async () => {
    (api.signUp as jest.Mock).mockResolvedValue({
      userConfirmed: false,
      codeDeliveredTo: 'a***@example.com',
    });
    const result = await renderAuth();

    await act(async () => {
      await result.current.signUp('Ada@example.com', 'Hunter2xy', 'Ada');
    });

    expect(result.current.status).toBe('signedOut');
    expect(result.current.pendingConfirmation).toEqual({
      email: 'Ada@example.com',
      destination: 'a***@example.com',
    });
    expect(api.signIn).not.toHaveBeenCalled();
  });

  it('signs straight in when the pool auto-confirms', async () => {
    (api.signUp as jest.Mock).mockResolvedValue({ userConfirmed: true });
    (api.signIn as jest.Mock).mockResolvedValue(identity);
    const result = await renderAuth();

    await act(async () => {
      await result.current.signUp('ada@example.com', 'Hunter2xy');
    });

    expect(result.current.status).toBe('signedIn');
    expect(result.current.pendingConfirmation).toBeNull();
  });

  it('propagates a rejected sign-up', async () => {
    (api.signUp as jest.Mock).mockRejectedValue(
      new ApiError(409, 'Account exists', { code: 'UsernameExistsException' }),
    );
    const result = await renderAuth();

    await act(async () => {
      await expect(
        result.current.signUp('ada@example.com', 'Hunter2xy'),
      ).rejects.toThrow('Account exists');
    });
    expect(result.current.pendingConfirmation).toBeNull();
  });

  it('uses the simulated backend when Cognito is absent', async () => {
    (AuthApi.register as jest.Mock).mockResolvedValue({
      token: 'dev-token-1',
      user: { id: 'local-a', email: 'a@b.c' },
    });
    const result = await renderAuth(false);

    await act(async () => {
      await result.current.signUp('a@b.c', 'Hunter2xy');
    });

    expect(AuthApi.register).toHaveBeenCalled();
    expect(api.signUp).not.toHaveBeenCalled();
    expect(result.current.status).toBe('signedIn');
  });
});

describe('confirmSignUp', () => {
  async function pendingResult() {
    (api.signUp as jest.Mock).mockResolvedValue({ userConfirmed: false });
    const result = await renderAuth();
    await act(async () => {
      await result.current.signUp('ada@example.com', 'Hunter2xy');
    });
    return result;
  }

  it('confirms and signs in with the password from this session', async () => {
    const result = await pendingResult();
    (api.signIn as jest.Mock).mockResolvedValue(identity);

    await act(async () => {
      await result.current.confirmSignUp('123456');
    });

    expect(api.confirmSignUp).toHaveBeenCalledWith('ada@example.com', '123456');
    expect(api.signIn).toHaveBeenCalledWith('ada@example.com', 'Hunter2xy');
    expect(result.current.status).toBe('signedIn');
    expect(result.current.pendingConfirmation).toBeNull();
  });

  it('rejects when nothing is awaiting confirmation', async () => {
    const result = await renderAuth();
    await act(async () => {
      await expect(result.current.confirmSignUp('123456')).rejects.toThrow(
        /no account waiting/i,
      );
    });
  });

  it('keeps the step open when the code is wrong', async () => {
    const result = await pendingResult();
    (api.confirmSignUp as jest.Mock).mockRejectedValue(
      new ApiError(400, "That code isn't right.", { code: 'CodeMismatchException' }),
    );

    await act(async () => {
      await expect(result.current.confirmSignUp('000000')).rejects.toThrow();
    });
    expect(result.current.pendingConfirmation).not.toBeNull();
  });

  it('resends a code and updates the destination', async () => {
    const result = await pendingResult();
    (api.resendConfirmationCode as jest.Mock).mockResolvedValue('a***@example.com');

    await act(async () => {
      await result.current.resendConfirmationCode();
    });

    expect(result.current.pendingConfirmation).toMatchObject({
      destination: 'a***@example.com',
    });
  });

  it('abandons the step on cancel', async () => {
    const result = await pendingResult();

    act(() => result.current.cancelConfirmation());

    expect(result.current.pendingConfirmation).toBeNull();
  });
});

// ── Sign-in ────────────────────────────────────────────────────────

describe('signIn', () => {
  it('signs in and exposes the identity', async () => {
    (api.signIn as jest.Mock).mockResolvedValue(identity);
    const result = await renderAuth();

    await act(async () => {
      await result.current.signIn('ada@example.com', 'Hunter2xy');
    });

    expect(result.current.status).toBe('signedIn');
    expect(result.current.user).toEqual(identity);
  });

  it('resumes an unfinished sign-up rather than reporting an error', async () => {
    (api.signIn as jest.Mock).mockRejectedValue(
      new ApiError(403, 'Not confirmed', { code: 'UserNotConfirmedException' }),
    );
    const result = await renderAuth();

    await act(async () => {
      // Resolves — an unconfirmed account is a missing step, not a failure.
      await result.current.signIn('ada@example.com', 'Hunter2xy');
    });

    expect(result.current.pendingConfirmation).toEqual({ email: 'ada@example.com' });
    expect(api.resendConfirmationCode).toHaveBeenCalledWith('ada@example.com');
    expect(result.current.status).toBe('signedOut');
  });

  it('resolves without waiting for the courtesy resend', async () => {
    // Regression: the confirmation step renders as soon as
    // pendingConfirmation is set, but the screen disables the code field
    // while signIn is still pending. Awaiting the resend here left that
    // field read-only for the whole round trip — the full timeout when
    // the pool is unreachable.
    (api.signIn as jest.Mock).mockRejectedValue(
      new ApiError(403, 'Not confirmed', { code: 'UserNotConfirmedException' }),
    );
    let releaseResend: (destination: string) => void = () => {};
    (api.resendConfirmationCode as jest.Mock).mockReturnValue(
      new Promise<string>((resolve) => {
        releaseResend = resolve;
      }),
    );
    const result = await renderAuth();

    await act(async () => {
      await result.current.signIn('ada@example.com', 'Hunter2xy');
    });

    // Settled, and the step is up, while the resend is still in flight.
    expect(result.current.pendingConfirmation).toEqual({ email: 'ada@example.com' });

    await act(async () => {
      releaseResend('a***@example.com');
    });
    expect(result.current.pendingConfirmation).toMatchObject({
      destination: 'a***@example.com',
    });
  });

  it('does not resurrect a confirmation the user already cancelled', async () => {
    (api.signIn as jest.Mock).mockRejectedValue(
      new ApiError(403, 'Not confirmed', { code: 'UserNotConfirmedException' }),
    );
    let releaseResend: (destination: string) => void = () => {};
    (api.resendConfirmationCode as jest.Mock).mockReturnValue(
      new Promise<string>((resolve) => {
        releaseResend = resolve;
      }),
    );
    const result = await renderAuth();

    await act(async () => {
      await result.current.signIn('ada@example.com', 'Hunter2xy');
    });
    act(() => result.current.cancelConfirmation());

    await act(async () => {
      releaseResend('a***@example.com');
    });
    expect(result.current.pendingConfirmation).toBeNull();
  });

  it('still resumes when the resend itself fails', async () => {
    (api.signIn as jest.Mock).mockRejectedValue(
      new ApiError(403, 'Not confirmed', { code: 'UserNotConfirmedException' }),
    );
    (api.resendConfirmationCode as jest.Mock).mockRejectedValue(
      new ApiError(429, 'Too many attempts.'),
    );
    const result = await renderAuth();

    await act(async () => {
      await result.current.signIn('ada@example.com', 'Hunter2xy');
    });
    expect(result.current.pendingConfirmation).not.toBeNull();
  });

  it('confirms with the password captured during the failed sign-in', async () => {
    (api.signIn as jest.Mock).mockRejectedValueOnce(
      new ApiError(403, 'Not confirmed', { code: 'UserNotConfirmedException' }),
    );
    const result = await renderAuth();
    await act(async () => {
      await result.current.signIn('ada@example.com', 'Hunter2xy');
    });

    (api.signIn as jest.Mock).mockResolvedValue(identity);
    await act(async () => {
      await result.current.confirmSignUp('123456');
    });

    expect(api.signIn).toHaveBeenLastCalledWith('ada@example.com', 'Hunter2xy');
    expect(result.current.status).toBe('signedIn');
  });

  it('propagates wrong credentials', async () => {
    (api.signIn as jest.Mock).mockRejectedValue(
      new ApiError(401, 'Incorrect email or password.', {
        code: 'NotAuthorizedException',
      }),
    );
    const result = await renderAuth();

    await act(async () => {
      await expect(
        result.current.signIn('ada@example.com', 'wrong'),
      ).rejects.toThrow('Incorrect email or password.');
    });
    expect(result.current.status).toBe('signedOut');
  });

  it('uses the simulated backend when Cognito is absent', async () => {
    (AuthApi.login as jest.Mock).mockResolvedValue({
      token: 'dev-token-1',
      user: { id: 'local-a', email: 'a@b.c' },
    });
    const result = await renderAuth(false);

    await act(async () => {
      await result.current.signIn('a@b.c', 'Hunter2xy');
    });

    expect(AuthApi.login).toHaveBeenCalled();
    expect(api.signIn).not.toHaveBeenCalled();
  });

  it('refuses to report signed in when the session cannot be persisted', async () => {
    (AuthApi.login as jest.Mock).mockResolvedValue({
      token: 'dev-token-1',
      user: { id: 'local-a', email: 'a@b.c' },
    });
    (AuthRepo.saveSession as jest.Mock).mockRejectedValue(new Error('disk full'));
    const result = await renderAuth(false);

    await act(async () => {
      await expect(result.current.signIn('a@b.c', 'Hunter2xy')).rejects.toThrow(
        /Couldn't save your session/,
      );
    });
    expect(result.current.status).toBe('signedOut');
  });
});

// ── Password reset ─────────────────────────────────────────────────

describe('password reset', () => {
  it('delegates the request and returns the destination', async () => {
    (api.forgotPassword as jest.Mock).mockResolvedValue('a***@example.com');
    const result = await renderAuth();

    let outcome: { destination?: string; needsConfirmation: boolean } | undefined;
    await act(async () => {
      outcome = await result.current.forgotPassword('ada@example.com');
    });

    expect(outcome).toEqual({
      destination: 'a***@example.com',
      needsConfirmation: false,
    });
  });

  it('routes an unconfirmed account to the confirmation step', async () => {
    // Cognito refuses a reset for an unverified email, reporting it as a
    // generic InvalidParameterException whose text is meaningless to a
    // user. The transport normalises it; this is the behaviour that
    // matters — confirm, don't report a failure.
    (api.forgotPassword as jest.Mock).mockRejectedValue(
      new ApiError(403, 'Your email address is not confirmed yet.', {
        code: 'UserNotConfirmedException',
      }),
    );
    (api.resendConfirmationCode as jest.Mock).mockResolvedValue('a***@example.com');
    const result = await renderAuth();

    let outcome: { destination?: string; needsConfirmation: boolean } | undefined;
    await act(async () => {
      outcome = await result.current.forgotPassword('  Ada@Example.com ');
    });

    expect(outcome).toEqual({ needsConfirmation: true });
    expect(result.current.pendingConfirmation).toMatchObject({
      email: 'Ada@Example.com',
    });
    // A fresh code goes out, so the step the user lands on is usable.
    expect(api.resendConfirmationCode).toHaveBeenCalledWith('  Ada@Example.com ');
  });

  it('does not capture a password when resuming from a reset', async () => {
    // There is no password to remember on this route, so confirming must
    // not try to sign in with a stale one.
    (api.forgotPassword as jest.Mock).mockRejectedValue(
      new ApiError(403, 'Your email address is not confirmed yet.', {
        code: 'UserNotConfirmedException',
      }),
    );
    const result = await renderAuth();
    await act(async () => {
      await result.current.forgotPassword('ada@example.com');
    });

    await act(async () => {
      await result.current.confirmSignUp('123456');
    });

    expect(api.confirmSignUp).toHaveBeenCalledWith('ada@example.com', '123456');
    expect(api.signIn).not.toHaveBeenCalled();
    expect(result.current.status).toBe('signedOut');
    expect(result.current.pendingConfirmation).toBeNull();
  });

  it('lets the user reach confirmation directly, without an error to trigger it', async () => {
    // The escape hatch for when Cognito's wording changes and the
    // automatic route stops recognising the case.
    (api.resendConfirmationCode as jest.Mock).mockResolvedValue('a***@example.com');
    const result = await renderAuth();

    await act(async () => {
      result.current.startConfirmation('ada@example.com');
    });

    expect(result.current.pendingConfirmation).toMatchObject({
      email: 'ada@example.com',
    });
    expect(api.resendConfirmationCode).toHaveBeenCalledWith('ada@example.com');
    expect(api.forgotPassword).not.toHaveBeenCalled();
  });

  it('does not sign in off a stale password after a manual confirmation', async () => {
    // A password captured by an earlier sign-in attempt must not leak
    // into a confirmation the user started by hand.
    (api.signIn as jest.Mock).mockRejectedValueOnce(
      new ApiError(403, 'Not confirmed', { code: 'UserNotConfirmedException' }),
    );
    const result = await renderAuth();
    await act(async () => {
      await result.current.signIn('ada@example.com', 'Hunter2xy');
    });
    act(() => result.current.cancelConfirmation());

    await act(async () => {
      result.current.startConfirmation('ada@example.com');
    });
    (api.signIn as jest.Mock).mockClear();
    await act(async () => {
      await result.current.confirmSignUp('123456');
    });

    expect(api.signIn).not.toHaveBeenCalled();
    expect(result.current.status).toBe('signedOut');
  });

  it('propagates a genuine reset failure', async () => {
    (api.forgotPassword as jest.Mock).mockRejectedValue(
      new ApiError(429, 'Too many attempts. Please wait a moment and try again.', {
        code: 'LimitExceededException',
      }),
    );
    const result = await renderAuth();

    await act(async () => {
      await expect(
        result.current.forgotPassword('ada@example.com'),
      ).rejects.toThrow('Too many attempts.');
    });
    expect(result.current.pendingConfirmation).toBeNull();
  });

  it('signs in with the new password once the reset completes', async () => {
    (api.signIn as jest.Mock).mockResolvedValue(identity);
    const result = await renderAuth();

    await act(async () => {
      await result.current.confirmForgotPassword(
        'ada@example.com',
        '123456',
        'Hunter3xy',
      );
    });

    expect(api.confirmForgotPassword).toHaveBeenCalledWith(
      'ada@example.com',
      '123456',
      'Hunter3xy',
    );
    expect(api.signIn).toHaveBeenCalledWith('ada@example.com', 'Hunter3xy');
    expect(result.current.status).toBe('signedIn');
  });
});

// ── Sign-out and expiry ────────────────────────────────────────────

describe('signOut', () => {
  it('clears the session', async () => {
    (api.isSignedIn as jest.Mock).mockResolvedValue(true);
    (api.getIdentity as jest.Mock).mockResolvedValue(identity);
    const result = await renderAuth();

    await act(async () => {
      await result.current.signOut();
    });

    expect(api.signOut).toHaveBeenCalled();
    expect(result.current.status).toBe('signedOut');
    expect(result.current.user).toBeNull();
  });

  it('clears locally even when revocation fails', async () => {
    (api.isSignedIn as jest.Mock).mockResolvedValue(true);
    (api.signOut as jest.Mock).mockRejectedValue(new Error('offline'));
    const result = await renderAuth();

    await act(async () => {
      await result.current.signOut();
    });
    expect(result.current.status).toBe('signedOut');
  });

  it('uses the simulated logout when Cognito is absent', async () => {
    const result = await renderAuth(false);
    await act(async () => {
      await result.current.signOut();
    });
    expect(AuthApi.logout).toHaveBeenCalled();
    expect(api.signOut).not.toHaveBeenCalled();
  });
});

describe('rejected token handling', () => {
  it('drops the session when the API reports 401', async () => {
    (api.isSignedIn as jest.Mock).mockResolvedValue(true);
    (api.getIdentity as jest.Mock).mockResolvedValue(identity);
    const result = await renderAuth();
    expect(result.current.status).toBe('signedIn');

    // Whatever the client registered is what a 401 will invoke.
    const handler = (apiClient.setOnUnauthorized as jest.Mock).mock.calls
      .map(([fn]) => fn)
      .filter(Boolean)
      .pop() as () => Promise<void>;

    await act(async () => {
      await handler();
    });

    expect(result.current.status).toBe('signedOut');
    expect(result.current.user).toBeNull();
  });
});

describe('useAuth outside a provider', () => {
  it('fails loudly rather than returning undefined', () => {
    expect(() => renderHook(() => useAuth())).toThrow(/within an <AuthProvider>/);
  });
});
