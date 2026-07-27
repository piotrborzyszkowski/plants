export { useCameraPermission } from './useCameraPermission';
export type { CameraPermissionStatus } from './useCameraPermission';

export { useAudioRecording } from './useAudioRecording';
export type { AudioRecordingState } from './useAudioRecording';

export { usePlantCandidates } from './usePlantCandidates';
export type { UsePlantCandidatesResult } from './usePlantCandidates';
export { usePlantProfile } from './usePlantProfile';
export type { UsePlantProfileResult } from './usePlantProfile';
export { describeSuggestionError } from './aiErrors';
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
