/**
 * AWS Cognito configuration.
 *
 * Replace these placeholders with your actual Cognito User Pool values.
 * These can also be injected via environment variables using a build-time
 * config approach (e.g. expo-constants + app.config.js extra fields).
 *
 * Required Cognito app-client settings:
 *   - Auth flows: ALLOW_USER_PASSWORD_AUTH + ALLOW_REFRESH_TOKEN_AUTH
 *   - No client secret (required for mobile clients)
 */
export const COGNITO_REGION = 'us-east-1'; // PLACEHOLDER
export const COGNITO_USER_POOL_ID = 'us-east-1_XXXXXXXXX'; // PLACEHOLDER
export const COGNITO_CLIENT_ID = 'XXXXXXXXXXXXXXXXXXXXXXXXXX'; // PLACEHOLDER

export const COGNITO_ENDPOINT = `https://cognito-idp.${COGNITO_REGION}.amazonaws.com/`;
