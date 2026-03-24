export { useCameraPermission } from './useCameraPermission';
export type { CameraPermissionStatus } from './useCameraPermission';

export { useAudioRecording } from './useAudioRecording';
export type { AudioRecordingState } from './useAudioRecording';

export { usePlantAISuggestions } from './usePlantAISuggestions';
export { usePlantAISuggestionsList } from './usePlantAISuggestionsList';
export { useThinkingIndicator } from '../data/ThinkingIndicatorContext';

// Re-export data hooks for convenience
export {
  useData,
  useAreas,
  useArea,
  usePlants,
  usePlant,
  usePlantsByArea,
} from '../data';
