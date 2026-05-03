import React from 'react';
import { View, ActivityIndicator } from 'react-native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useTheme } from '../theme';
import { useAuth } from '../data/AuthContext';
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
  LoginScreen,
  RegisterScreen,
} from '../screens';
import type { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

export const RootNavigator: React.FC = () => {
  const { colors, typography } = useTheme();
  const { ready, userId } = useAuth();

  // Show a blank loading screen while we restore the session
  if (!ready) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.bg }}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <Stack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: colors.surface },
        headerTintColor: colors.primary,
        headerTitleStyle: { ...typography.h3, color: colors.text },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.bg },
      }}
    >
      {userId == null ? (
        // ── Unauthenticated stack ──
        <>
          <Stack.Screen name="Login" component={LoginScreen} options={{ headerShown: false }} />
          <Stack.Screen name="Register" component={RegisterScreen} options={{ headerShown: false }} />
        </>
      ) : (
        // ── Authenticated stack ──
        <>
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
        options={{ title: 'Voice Note' }}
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
        </>
      )}
    </Stack.Navigator>
  );
};
