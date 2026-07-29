import type { NavigatorScreenParams } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { CompositeScreenProps } from '@react-navigation/native';
import type { CandidateSummary } from '../api';
import type { LocationKind, Reminder } from '../models';

// ──────────────────────────── Capture Types ─────────────────────

/** Mode selected on the capture screen */
export type CaptureMode = 'have' | 'want';

/** Data structure handed off from the capture screen to the next step */
export interface CaptureData {
  /** Whether the user has a plant or wants a plant */
  mode: CaptureMode;
  /** URI of the captured photo, or null if none */
  photo: string | null;
  /** URI of the recorded audio clip, or null if none */
  audioNote: string | null;
  /** Free-form text note, or empty string if none */
  textNote: string;
  /**
   * Area selected on the Capture screen (Want-plant flow).
   *
   * - `null`        — user chose "Any" or did not pick an area.
   * - `string` (id) — the internal id of the concrete Area selected.
   *
   * Consumed by the Add-plant form to pre-fill the Area field and
   * available downstream for LLM prompt construction.
   */
  targetAreaId: string | null;
}

// ──────────────────────────── Bottom Tabs ───────────────────────

export type MainTabParamList = {
  Home: { mode?: CaptureMode; areaId?: string } | undefined;
  SuggestTab: undefined;
  MyPlants: undefined;
  Reminders: undefined;
};

// ──────────────────────────── Root Stack ─────────────────────────

export type RootStackParamList = {
  MainTabs: NavigatorScreenParams<MainTabParamList>;
  PlantDetail: {
    plantId?: string;
    justAdded?: boolean;
    /**
     * Ask, once, whether to generate care reminders — set by the save
     * that just stored an AI care profile. The plan costs an AI check,
     * so it is offered rather than run.
     */
    offerCarePlan?: boolean;
  };
  AreaDetail: { areaId?: string };
  PlantSuggestions: { captureData: CaptureData };
  AddPlant: { status?: string; captureData?: CaptureData; areaId?: string; areaLocked?: boolean; plantId?: string; candidate?: CandidateSummary } | undefined;
  AddPlantToArea: { areaId: string };
  VoiceCapture: { areaId?: string } | undefined;
  SuggestPlant: { areaId?: string; areaName?: string };
  Analysis: { plantId?: string; captureData?: CaptureData };
  ComponentShowcase: undefined;
  ReminderForm: { plantId?: string; reminder?: Reminder } | undefined;
  Auth: { mode?: 'signIn' | 'signUp'; reason?: string } | undefined;
  Account: undefined;
  /**
   * Which place is being described. The kind fixes the setting, so the
   * screen never has to ask indoor-or-outdoor.
   */
  Conditions: { kind: LocationKind };
  Subscription: { reason?: string } | undefined;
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
