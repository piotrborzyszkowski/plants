/**
 * Cognito auth service — direct REST calls to the Cognito Identity Provider.
 *
 * Uses the USER_PASSWORD_AUTH flow which must be enabled in your User Pool
 * app-client settings (ALLOW_USER_PASSWORD_AUTH + ALLOW_REFRESH_TOKEN_AUTH).
 *
 * No additional packages required — uses the built-in fetch API.
 */
import { COGNITO_ENDPOINT, COGNITO_CLIENT_ID } from '../config/cognitoConfig';

interface CognitoAuthResult {
  IdToken: string;
  AccessToken: string;
  RefreshToken: string;
  ExpiresIn: number;
}

interface SignInResponse {
  idToken: string;
  accessToken: string;
  refreshToken: string;
}

async function cognitoPost(target: string, body: object): Promise<any> {
  const res = await fetch(COGNITO_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-amz-json-1.1',
      'X-Amz-Target': `AWSCognitoIdentityProviderService.${target}`,
    },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || data.__type || `Cognito error: ${res.status}`);
  }
  return data;
}

/** Sign in with email + password. Returns tokens on success. */
export async function signIn(email: string, password: string): Promise<SignInResponse> {
  const data = await cognitoPost('InitiateAuth', {
    AuthFlow: 'USER_PASSWORD_AUTH',
    ClientId: COGNITO_CLIENT_ID,
    AuthParameters: {
      USERNAME: email,
      PASSWORD: password,
    },
  });
  const result: CognitoAuthResult = data.AuthenticationResult;
  return {
    idToken: result.IdToken,
    accessToken: result.AccessToken,
    refreshToken: result.RefreshToken,
  };
}

/** Register a new user. Returns the username (email) so you can show the confirm step. */
export async function signUp(email: string, password: string, name: string): Promise<string> {
  await cognitoPost('SignUp', {
    ClientId: COGNITO_CLIENT_ID,
    Username: email,
    Password: password,
    UserAttributes: [
      { Name: 'email', Value: email },
      { Name: 'name', Value: name },
    ],
  });
  return email;
}

/** Confirm registration with the verification code sent by Cognito. */
export async function confirmSignUp(email: string, code: string): Promise<void> {
  await cognitoPost('ConfirmSignUp', {
    ClientId: COGNITO_CLIENT_ID,
    Username: email,
    ConfirmationCode: code,
  });
}

/** Use a refresh token to obtain a new IdToken + AccessToken. */
export async function refreshSession(refreshToken: string): Promise<SignInResponse> {
  const data = await cognitoPost('InitiateAuth', {
    AuthFlow: 'REFRESH_TOKEN_AUTH',
    ClientId: COGNITO_CLIENT_ID,
    AuthParameters: { REFRESH_TOKEN: refreshToken },
  });
  const result: CognitoAuthResult = data.AuthenticationResult;
  return {
    idToken: result.IdToken,
    accessToken: result.AccessToken,
    refreshToken,
  };
}

/** Decode the JWT sub claim without a library (no signature verification — use server-side for sensitive ops). */
export function getSubFromIdToken(idToken: string): string | null {
  try {
    const payload = idToken.split('.')[1];
    const decoded = JSON.parse(atob(payload));
    return decoded.sub ?? null;
  } catch {
    return null;
  }
}
