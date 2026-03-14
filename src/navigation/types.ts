import type { NavigatorScreenParams } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { CompositeScreenProps } from '@react-navigation/native';

// ──────────────────────────── Capture Types ─────────────────────

/** Mode selected in the capture screen tabs */
export type CaptureMode = 'have' | 'want';

/** Data collected on the capture screen, passed to the next flow */
export type CaptureData = {
  mode: CaptureMode;
  photoUri: string | null;
  audioUri: string | null;
  textNote: string;
};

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
  AddPlant: { status?: string } | undefined;
  Analysis: { plantId?: string; captureData?: CaptureData };
  CameraCapture: { mode?: CaptureMode } | undefined;
  ComponentShowcase: undefined;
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

