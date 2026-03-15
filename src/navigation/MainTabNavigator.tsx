import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Text } from 'react-native';
import { useTheme } from '../theme';
import { CameraCaptureScreen, MyPlantsScreen } from '../screens';
import type { MainTabParamList } from './types';

const Tab = createBottomTabNavigator<MainTabParamList>();

export const MainTabNavigator: React.FC = () => {
  const { colors, typography } = useTheme();

  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          paddingBottom: 8,
          paddingTop: 8,
          height: 60,
        },
        tabBarLabelStyle: {
          ...typography.caption,
        },
      }}
    >
      <Tab.Screen
        name="Home"
        component={CameraCaptureScreen}
        options={{
          tabBarLabel: 'Capture',
          tabBarIcon: ({ color, size }) => (
            <Text style={{ fontSize: size, color }}>📷</Text>
          ),
        }}
      />
      <Tab.Screen
        name="MyPlants"
        component={MyPlantsScreen}
        options={{
          tabBarLabel: 'My Plants',
          tabBarIcon: ({ color, size }) => (
            <Text style={{ fontSize: size, color }}>🪴</Text>
          ),
        }}
      />
    </Tab.Navigator>
  );
};

