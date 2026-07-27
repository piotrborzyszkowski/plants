/**
 * Cognito Identity Provider transport.
 *
 * The whole account lifecycle (sign-up, email confirmation, sign-in,
 * token refresh, password reset) runs against the public Cognito IdP
 * REST endpoint, which needs no SDK and no AWS credentials: it is a
 * plain JSON-over-HTTPS API selected by an `X-Amz-Target` header.
 *
 * The configured app client must be a **public** client (no client
 * secret) — a secret would require every call to carry a SECRET_HASH
 * computed from it, and shipping a secret in a mobile bundle does not
 * make it secret anyway. `USER_PASSWORD_AUTH` must be enabled on it for
 * the built-in sign-in flow.
 *
 * Cognito reports failures as `{ __type, message }` with a 400 status
 * regardless of the actual cause, so `mapCognitoError` translates the
 * exception name into a sensible HTTP status plus a message that is
 * safe and useful to show a user. `ApiError.code` keeps the raw name
 * for callers that need to branch (e.g. "confirm your email first").
 */

import { apiConfig } from './config';
import { ApiError } from './errors';

/** Cognito IdP operations used by the app. */
export type CognitoTarget =
  | 'InitiateAuth'
  | 'SignUp'
  | 'ConfirmSignUp'
  | 'ResendConfirmationCode'
  | 'ForgotPassword'
  | 'ConfirmForgotPassword'
  | 'RevokeToken'
  | 'GetUser';

/** True when the build has the Cognito pool/client wired up. */
export function isCognitoConfigured(): boolean {
  return Boolean(apiConfig.cognito.clientId);
}

/** Where a confirmation / reset code was sent, e.g. "j***@example.com". */
export interface CodeDeliveryDetails {
  Destination?: string;
  DeliveryMedium?: string;
  AttributeName?: string;
}

/**
 * Cognito's message when a password reset is attempted for an account
 * whose email was never verified — i.e. sign-up was never confirmed.
 * Matched on text because the exception name it arrives under
 * (`InvalidParameterException`) is also used for ordinary bad input.
 */
const UNVERIFIED_CONTACT = /no registered\/verified email or phone/i;

/**
 * Map a Cognito exception name onto an HTTP status and a user-facing
 * message. Unknown names fall back to Cognito's own message.
 *
 * The resulting `code` is *normalised*, not always verbatim: where
 * Cognito reports one situation under different names depending on the
 * operation, callers get the one name that describes the situation. An
 * unconfirmed account is the case that matters — it surfaces as
 * `UserNotConfirmedException` whether it came from a sign-in or from a
 * password reset, so one branch handles both.
 *
 * Sign-in failures deliberately collapse "no such user" and "wrong
 * password" into one message so the screen can't be used to test
 * which email addresses have accounts.
 */
function mapCognitoError(type: string, message: string): ApiError {
  const code = type.split('#').pop() ?? type;

  switch (code) {
    case 'NotAuthorizedException':
      // Also covers a refresh token that was revoked or has expired.
      return new ApiError(401, 'Incorrect email or password.', { code });
    case 'UserNotFoundException':
      return new ApiError(401, 'Incorrect email or password.', { code });
    case 'UserNotConfirmedException':
      return new ApiError(403, 'Your email address is not confirmed yet.', { code });
    case 'UsernameExistsException':
      return new ApiError(
        409,
        'An account with this email already exists. Try signing in instead.',
        { code },
      );
    case 'InvalidPasswordException':
      // Cognito's message spells out the pool's password policy.
      return new ApiError(400, message || 'That password does not meet the requirements.', {
        code,
      });
    case 'InvalidParameterException':
      // ForgotPassword against an account that never confirmed its email
      // fails here rather than with UserNotConfirmedException, and the
      // only thing distinguishing it is the message text. The user's real
      // problem is an unconfirmed account, so normalise it to that — see
      // UNVERIFIED_CONTACT.
      if (UNVERIFIED_CONTACT.test(message)) {
        return new ApiError(403, 'Your email address is not confirmed yet.', {
          code: 'UserNotConfirmedException',
        });
      }
      return new ApiError(400, message || 'Please check the details you entered.', { code });
    case 'CodeMismatchException':
      return new ApiError(400, "That code isn't right. Please check it and try again.", {
        code,
      });
    case 'ExpiredCodeException':
      return new ApiError(400, 'That code has expired. Request a new one.', { code });
    case 'LimitExceededException':
    case 'TooManyRequestsException':
    case 'TooManyFailedAttemptsException':
      return new ApiError(429, 'Too many attempts. Please wait a moment and try again.', {
        code,
      });
    case 'CodeDeliveryFailureException':
      return new ApiError(502, "We couldn't send the code to that address.", { code });
    case 'UserLambdaValidationException':
      return new ApiError(400, message || 'Sign-up was rejected. Please try again.', { code });
    default:
      return new ApiError(400, message || 'Authentication failed.', { code });
  }
}

/**
 * Call one Cognito IdP operation.
 *
 * @throws ApiError — status 0 for network failures, otherwise the
 *   mapped status for the Cognito exception.
 */
export async function cognitoRequest<T>(
  target: CognitoTarget,
  body: Record<string, unknown>,
): Promise<T> {
  const { region, clientId } = apiConfig.cognito;
  if (!clientId) {
    throw new ApiError(
      401,
      'Sign-in is not available in this build (EXPO_PUBLIC_COGNITO_CLIENT_ID is missing).',
      { code: 'NotConfigured' },
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), apiConfig.timeoutMs);

  let response: Response;
  try {
    response = await fetch(`https://cognito-idp.${region}.amazonaws.com/`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-amz-json-1.1',
        'X-Amz-Target': `AWSCognitoIdentityProviderService.${target}`,
      },
      body: JSON.stringify({ ClientId: clientId, ...body }),
      signal: controller.signal,
    });
  } catch (err) {
    if (controller.signal.aborted) {
      throw new ApiError(0, 'The authentication service took too long to respond.', {
        isTimeout: true,
      });
    }
    throw new ApiError(0, 'Could not reach the authentication service. Check your connection.');
  } finally {
    clearTimeout(timer);
  }

  const payload = (await response.json().catch(() => ({}))) as Record<string, unknown> & {
    __type?: string;
    message?: string;
  };

  if (!response.ok) {
    throw mapCognitoError(payload.__type ?? '', payload.message ?? '');
  }
  return payload as T;
}

/**
 * Some operations take the access token rather than the client id in
 * the body; `ClientId` is harmless there but omitted for clarity.
 */
export function normaliseUsername(email: string): string {
  return email.trim().toLowerCase();
}
