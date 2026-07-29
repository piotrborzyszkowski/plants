import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useTheme } from '../theme';
import { MainTabNavigator } from './MainTabNavigator';
import {
  PlantDetailScreen,
  AreaDetailScreen,
  PlantSuggestionsScreen,
  AddPlantScreen,
  AddPlantToAreaScreen,
  VoiceCaptureScreen,
  SuggestPlantScreen,
  AnalysisScreen,
  ComponentShowcaseScreen,
  ReminderFormScreen,
  AuthScreen,
  AccountScreen,
  SubscriptionScreen,
  ConditionsScreen,
} from '../screens';
import type { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

export const RootNavigator: React.FC = () => {
  const { colors, typography } = useTheme();

  return (
    <Stack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: colors.surface },
        headerTintColor: colors.primary,
        headerTitleStyle: { ...typography.h3, color: colors.text },
        headerShadowVisible: false,
        // The back button labels itself from the previous route's title,
        // and most screens here draw their own <AppBar> with the native
        // header off — so they have no title to lend it and the raw route
        // name shows through ("MainTabs"). Chevron only: nothing to leak,
        // and it matches the screens that already use <AppBar>.
        headerBackButtonDisplayMode: 'minimal',
        contentStyle: { backgroundColor: colors.bg },
      }}
    >
      <Stack.Screen
        name="MainTabs"
        component={MainTabNavigator}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="PlantDetail"
        component={PlantDetailScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="AreaDetail"
        component={AreaDetailScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="PlantSuggestions"
        component={PlantSuggestionsScreen}
        options={{ title: 'Suggestions' }}
      />
      <Stack.Screen
        name="AddPlant"
        component={AddPlantScreen}
        options={{ title: 'Add Plant' }}
      />
      <Stack.Screen
        name="AddPlantToArea"
        component={AddPlantToAreaScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="VoiceCapture"
        component={VoiceCaptureScreen}
        // Draws its own <AppBar>: with the native header on as well, the
        // screen showed two stacked title bars.
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="SuggestPlant"
        component={SuggestPlantScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="Analysis"
        component={AnalysisScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="ComponentShowcase"
        component={ComponentShowcaseScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="ReminderForm"
        component={ReminderFormScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="Auth"
        component={AuthScreen}
        options={{ headerShown: false, presentation: 'modal' }}
      />
      <Stack.Screen
        name="Account"
        component={AccountScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="Conditions"
        component={ConditionsScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="Subscription"
        component={SubscriptionScreen}
        options={{ headerShown: false, presentation: 'modal' }}
      />
    </Stack.Navigator>
  );
};
