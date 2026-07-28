export { useCameraPermission } from './useCameraPermission';
export type { CameraPermissionStatus } from './useCameraPermission';

export { useAudioRecording } from './useAudioRecording';
export type { AudioRecordingState } from './useAudioRecording';

export { usePlantCandidates } from './usePlantCandidates';
export type { UsePlantCandidatesResult } from './usePlantCandidates';
export { usePlantProfile } from './usePlantProfile';
export type { UsePlantProfileResult } from './usePlantProfile';
export { usePhotoPicker } from './usePhotoPicker';
export type { UsePhotoPickerResult } from './usePhotoPicker';
export { useLocationInterpreter } from './useLocationInterpreter';
export type { UseLocationInterpreterResult } from './useLocationInterpreter';
export { useCarePlan } from './useCarePlan';
export type { UseCarePlanResult, CarePlanReceipt } from './useCarePlan';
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
