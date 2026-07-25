export { getPlantSuggestions, getPlantSuggestionsList, getPlantSuggestionsListPaginated, scoreToMatchQuality } from './aiSuggestions';
export type { PlantAISuggestion, PaginatedSuggestionsResult, MatchQuality, Difficulty } from './aiSuggestions';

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

