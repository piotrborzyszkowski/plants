import React, { useCallback, useEffect, useRef, useState } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import * as Notifications from 'expo-notifications';
import { ThemeProvider } from './src/theme';
import { AuthProvider, SubscriptionProvider, DataProvider, ThinkingIndicatorProvider, ConditionsProvider, SyncProvider } from './src/data';
import { RemindersProvider, useReminders } from './src/data/RemindersContext';
import { RootNavigator } from './src/navigation';
import { SplashOverlay, ThinkingBar } from './src/components';
import type { NavigationContainerRef } from '@react-navigation/native';
import type { RootStackParamList } from './src/navigation/types';

/**
 * Inner component that has access to RemindersContext for landing logic
 * and notification tap handling.
 */
function AppInner({
  navigationRef,
  splashDone,
}: {
  navigationRef: React.RefObject<NavigationContainerRef<RootStackParamList> | null>;
  splashDone: boolean;
}) {
  const { hasActiveReminders, loading } = useReminders();
  const [initialRouteHandled, setInitialRouteHandled] = useState(false);

  // Land on the Reminders tab when the user already has reminders.
  //
  // The decision is taken once, as soon as the first load resolves, and
  // latched either way — otherwise the effect stays armed for a user who
  // launched with none, and the first reminder they create later (say,
  // by accepting a care plan) teleports them out of whatever screen they
  // were on.
  useEffect(() => {
    if (!splashDone || initialRouteHandled || loading) return;
    setInitialRouteHandled(true);
    if (hasActiveReminders && navigationRef.current) {
      navigationRef.current.navigate('MainTabs', { screen: 'Reminders' });
    }
  }, [splashDone, loading, hasActiveReminders, initialRouteHandled, navigationRef]);

  // Handle notification taps → deep-link to plant reminders
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data as Record<string, unknown> | null;
      if (data?.type === 'reminder' && data.plantId && navigationRef.current) {
        navigationRef.current.navigate('PlantDetail', { plantId: data.plantId as string });
      }
    });
    return () => sub.remove();
  }, [navigationRef]);

  return null;
}

export default function App() {
  const [splashDone, setSplashDone] = useState(false);
  const handleSplashFinish = useCallback(() => setSplashDone(true), []);
  const navigationRef = useRef<NavigationContainerRef<RootStackParamList>>(null);

  return (
    <ThemeProvider>
      <AuthProvider>
        <SyncProvider>
        <SubscriptionProvider>
          <ConditionsProvider>
          <DataProvider>
            <ThinkingIndicatorProvider>
              <RemindersProvider>
                <NavigationContainer ref={navigationRef}>
                  <StatusBar style="dark" />
                  <RootNavigator />
                  <AppInner navigationRef={navigationRef} splashDone={splashDone} />
                </NavigationContainer>
                {/* Global overlays */}
                <ThinkingBar />
                {!splashDone && <SplashOverlay onFinish={handleSplashFinish} />}
              </RemindersProvider>
            </ThinkingIndicatorProvider>
          </DataProvider>
          </ConditionsProvider>
        </SubscriptionProvider>
        </SyncProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
