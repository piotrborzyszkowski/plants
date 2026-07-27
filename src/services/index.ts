export { getCandidates, getCandidatesPaginated, getTopCandidate, isEmptyOutcome } from './aiSuggestions';
export type { CandidateResult, PaginatedCandidatesResult } from './aiSuggestions';

export { fetchPlantProfile } from './plantProfile';
export type { ProfileResult } from './plantProfile';

export { buildWateringSchedule, isOutdoors, suspendsInWinter } from './wateringSchedule';
export {
  candidateToFormValues,
  profileToFormValues,
  describeWatering,
  describeLight,
  describeOtherCare,
  describeCadence,
} from './profileToPlant';
export type { WateringSchedule, WateringPhase } from './wateringSchedule';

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

