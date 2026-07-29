export { getCandidates, getCandidatesPaginated, getTopCandidate, isEmptyOutcome } from './aiSuggestions';
export type { CandidateResult, PaginatedCandidatesResult } from './aiSuggestions';

export { fetchPlantProfile, buildCareSnapshot, isSnapshotStale } from './plantProfile';
export type { ProfileResult } from './plantProfile';

export {
  buildCarePlan,
  buildEstablishmentReminder,
  cadenceToPattern,
} from './carePlan';
export type { CarePlan } from './carePlan';

export { buildWateringSchedule, isOutdoors, suspendsInWinter } from './wateringSchedule';
export {
  buildCareSections,
  buildSeasonStrip,
  establishmentWeeksLeft,
} from './careSections';
export type { CareSection, CareLine, CareTone } from './careSections';
export {
  candidateToFormValues,
  effectiveCadence,
  effectiveLight,
  cadenceFromSpec,
  profileWithOverrides,
  describeCadence,
  describeLightBand,
  LIGHT_SHORT_LABEL,
  OUTDOOR_LIGHT_BANDS,
  INDOOR_LIGHT_BANDS,
} from './plantCare';
export type { WateringSchedule, WateringPhase } from './wateringSchedule';

export {
  conditionsForArea,
  locationForArea,
  defaultConditions,
  saveConditionsForKind,
  kindForSetting,
  listLocations,
} from './locations';
export type { LocationNotes } from './locations';

export { analyzePlant } from './plantAnalysis';
export type { PlantAnalysis } from './plantAnalysis';

export {
  startInterpretation,
  continueInterpretation,
  questionText,
} from './locationInterpreter';
export type { InterpretSession, InterpretResult } from './locationInterpreter';

export {
  areaToPlacement,
  placementToAreaConditions,
  hasCompletePlacement,
  missingPlacementFields,
  settingsConflict,
  PLACEMENT_FIELD_LABEL,
} from './areaPlacement';

export { thinkingIndicator, ThinkingIndicatorService } from './thinkingIndicator';
export type { ThinkingListener, TrackOptions } from './thinkingIndicator';

export * from './reminderService';
export * from './notificationService';

export { apiFetch, setAuthToken, getAuthToken, setAuthTokenProvider, setOnUnauthorized, setOnEntitlementRequired, ApiError } from './apiClient';
export * as authApi from './authApi';
export type { AuthUser, AuthSession, RegisterInput, LoginInput } from './authApi';
export * as subscriptionApi from './subscriptionApi';
export { PLAN_INFO, isEntitled } from './subscriptionApi';
export type { Subscription, SubscriptionPlan, PlanInfo } from './subscriptionApi';

