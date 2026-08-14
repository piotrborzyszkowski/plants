export { DataProvider, useData } from './DataContext';
export type { DataContextValue } from './DataContext';

export { useAreas, useArea, usePlants, usePlant, usePlantsByArea, usePlantsWithNoArea } from './hooks';
export type { UsePlantsFilters } from './hooks';

export { ThinkingIndicatorProvider, useThinkingIndicator } from './ThinkingIndicatorContext';

export { RemindersProvider, useReminders } from './RemindersContext';
export type { RemindersContextValue } from './RemindersContext';

export { AuthProvider, useAuth } from './AuthContext';
export type {
  AuthContextValue,
  AuthStatus,
  AuthUser,
  PendingConfirmation,
} from './AuthContext';

export { SubscriptionProvider, useSubscription } from './SubscriptionContext';
export type { SubscriptionContextValue } from './SubscriptionContext';

export { ConditionsProvider, useConditions } from './ConditionsContext';
export type { ConditionsContextValue } from './ConditionsContext';

export { SyncProvider, useSync } from './SyncContext';
export type { SyncContextValue } from './SyncContext';
