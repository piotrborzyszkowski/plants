export { apiConfig } from './config';
export type { ApiConfig, CognitoConfig } from './config';

export { ApiError } from './errors';

export {
  signIn,
  signOut,
  isSignedIn,
  getAccessToken,
  refreshAccessToken,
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

export {
  validatePassword,
  describePasswordProblems,
  PASSWORD_MIN_LENGTH,
  PASSWORD_RULE_HINT,
} from './passwordPolicy';
export type { PasswordPolicyResult, PasswordProblem } from './passwordPolicy';

export { postJson, getJson, patchJson } from './httpClient';
export type { RequestOptions } from './httpClient';

export { getHealth } from './health';
export type { HealthResponse } from './health';

export { listSpecies, getSpecies, SPECIES_PAGE_LIMIT_MAX } from './speciesClient';
export type {
  CatalogSpeciesItem,
  SpeciesPage,
  ListSpeciesParams,
} from './speciesClient';

export {
  createArea,
  listAreas,
  getArea,
  updateArea,
  archiveArea,
} from './areasClient';
export type {
  AreaItem,
  AreaWithPlants,
  CreateAreaInput,
  UpdateAreaInput,
  GetAreaOptions,
} from './areasClient';

export {
  createPlant,
  listPlants,
  getPlant,
  updatePlant,
  markPlanted,
} from './plantsClient';
export type {
  PlantItem,
  PlantDetail,
  PlantStatus,
  PlantState,
  CreatePlantInput,
  UpdatePlantInput,
} from './plantsClient';

export { photoUriToPayload } from './photo';
export type { PhotoPayload, PhotoMediaType } from './photo';

export {
  identifyPlant,
  suggestPlantsForArea,
  getPlantProfile,
  interpretLocation,
  generateCarePlan,
  carePlanReminderToInput,
  plantProfileCacheKey,
  candidateBand,
  isPetSafe,
  isWinterHardy,
  describeSize,
  describeSun,
} from './aiClient';
export type {
  IdentifyPlantRequest,
  SuggestPlantsRequest,
  PlantProfileRequest,
  InterpretLocationRequest,
  CarePlanRequest,
  CarePlanReminder,
  CarePlanResponse,
  CandidateBand,
} from './aiClient';

export type {
  Season,
  SoilTexture,
  Drainage,
  SoilPhBand,
  PlantType,
  Lifecycle,
  FoliageRetention,
  GrowthRate,
  SpreadHabit,
  Difficulty,
  WateringNeed,
  CompassPoint,
  HumidityLevel,
  HumidityReading,
  ClimateZone,
  LocalConditions,
  SuggestPlacement,
  SuggestConstraints,
  SuggestPurpose,
  PlantIdentity,
  Certainty,
  MatchScore,
  Range,
  SizeSpec,
  SunSpec,
  SoilSummary,
  SoilSpec,
  SafetySpec,
  HardinessSummary,
  HardinessSpec,
  CandidateSummary,
  IdentifyOutcome,
  SuggestOutcome,
  IdentifyResponse,
  SuggestResponse,
  WateringSpec,
  ContainerSpec,
  HumiditySpec,
  ExposureSpec,
  PlantProfile,
  PlantProfileResponse,
  TemperatureRegime,
  InterpretScope,
  InterpretAnswer,
  RefinementQuestion,
  InterpretLocationResponse,
} from './aiTypes';
