export { apiConfig } from './config';
export type { ApiConfig, CognitoConfig } from './config';

export { ApiError } from './errors';

export {
  signIn,
  signOut,
  isSignedIn,
  getAccessToken,
  getIdentity,
  setTokenProvider,
  isCognitoConfigured,
  signUp,
  confirmSignUp,
  resendConfirmationCode,
  forgotPassword,
  confirmForgotPassword,
} from './auth';
export type { TokenProvider, AuthIdentity, SignUpResult } from './auth';

export { postJson, getJson } from './httpClient';
export type { RequestOptions } from './httpClient';

export { photoUriToPayload } from './photo';
export type { PhotoPayload, PhotoMediaType } from './photo';

export {
  identifyPlant,
  suggestPlantsForArea,
  generateCarePlan,
  carePlanReminderToInput,
} from './aiClient';
export type {
  AiPlantSuggestion,
  AiCandidatesResponse,
  AiDifficulty,
  IdentifyPlantRequest,
  SuggestPlantsRequest,
  CarePlanRequest,
  CarePlanReminder,
  CarePlanResponse,
} from './aiClient';
