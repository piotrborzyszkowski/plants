import type { NavigatorScreenParams } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { CompositeScreenProps } from '@react-navigation/native';

// ──────────────────────────── Bottom Tabs ───────────────────────

export type MainTabParamList = {
  Home: undefined;
  MyPlants: undefined;
};

// ──────────────────────────── Root Stack ─────────────────────────

export type RootStackParamList = {
  MainTabs: NavigatorScreenParams<MainTabParamList>;
  PlantDetail: { plantId?: string };
  AreaDetail: { areaId?: string };
  AddPlant: undefined;
  Analysis: { plantId?: string };
  Suggestions: undefined;
  SuggestionsResult: { query: string; areaId?: string };
};

// ──────────────────────────── Screen Props ──────────────────────

export type RootStackScreenProps<T extends keyof RootStackParamList> =
  NativeStackScreenProps<RootStackParamList, T>;

export type MainTabScreenProps<T extends keyof MainTabParamList> =
  CompositeScreenProps<
    BottomTabScreenProps<MainTabParamList, T>,
    NativeStackScreenProps<RootStackParamList>
  >;

// Augment the global namespace so useNavigation() is typed everywhere
declare global {
  namespace ReactNavigation {
    interface RootParamList extends RootStackParamList {}
  }
}

