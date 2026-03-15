import { useState, useCallback, useRef, useEffect } from 'react';
import {
  useAudioRecorder,
  useAudioRecorderState,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
} from 'expo-audio';

export type AudioRecordingState = 'idle' | 'recording' | 'recorded';

interface UseAudioRecordingReturn {
  /** expo-audio is available in Expo Go for SDK 55 */
  isAvailable: boolean;
  /** Current state of the audio recording flow */
  state: AudioRecordingState;
  /** Duration of the current/completed recording in seconds */
  duration: number;
  /** URI of the recorded audio file, null if no recording */
  audioUri: string | null;
  /** Whether audio playback is currently active */
  isPlaying: boolean;
  /** Start a new recording */
  startRecording: () => Promise<void>;
  /** Stop the current recording */
  stopRecording: () => Promise<void>;
  /** Play the recorded audio clip */
  playAudio: () => Promise<void>;
  /** Pause audio playback */
  pauseAudio: () => Promise<void>;
  /** Delete the recorded audio and return to idle */
  deleteRecording: () => Promise<void>;
}

export function useAudioRecording(): UseAudioRecordingReturn {
  const [state, setState] = useState<AudioRecordingState>('idle');
  const [audioUri, setAudioUri] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);

  // expo-audio recorder (SDK 55 replacement for expo-av)
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(recorder, 500);

  // Playback via expo-audio player — source set when a recording is available
  const player = useAudioPlayer(audioUri ? { uri: audioUri } : null);
  const playerStatus = useAudioPlayerStatus(player);

  // Keep isPlaying in sync with the player
  useEffect(() => {
    setIsPlaying(playerStatus.playing);
  }, [playerStatus.playing]);

  // Derive duration: while recording use recorderState, after recording use stored value
  const storedDurationRef = useRef(0);
  const duration =
    state === 'recording'
      ? Math.floor(recorderState.durationMillis / 1000)
      : storedDurationRef.current;

  const startRecording = useCallback(async () => {
    try {
      const { granted } = await requestRecordingPermissionsAsync();
      if (!granted) return;

      await setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: true,
      });

      setAudioUri(null);
      storedDurationRef.current = 0;
      setState('recording');

      await recorder.prepareToRecordAsync();
      recorder.record();
    } catch (error) {
      console.warn('Failed to start recording:', error);
      setState('idle');
    }
  }, [recorder]);

  const stopRecording = useCallback(async () => {
    try {
      await recorder.stop();

      const uri = recorder.uri;

      await setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
      });

      if (uri) {
        storedDurationRef.current = Math.floor(recorderState.durationMillis / 1000);
        setAudioUri(uri);
        setState('recorded');
      } else {
        setState('idle');
      }
    } catch (error) {
      console.warn('Failed to stop recording:', error);
      setState('idle');
    }
  }, [recorder, recorderState.durationMillis]);

  const playAudio = useCallback(async () => {
    if (!audioUri) return;
    try {
      player.seekTo(0);
      player.play();
    } catch (error) {
      console.warn('Failed to play audio:', error);
    }
  }, [audioUri, player]);

  const pauseAudio = useCallback(async () => {
    try {
      player.pause();
    } catch (error) {
      console.warn('Failed to pause audio:', error);
    }
  }, [player]);

  const deleteRecording = useCallback(async () => {
    try {
      player.pause();
      setAudioUri(null);
      storedDurationRef.current = 0;
      setIsPlaying(false);
      setState('idle');
    } catch (error) {
      console.warn('Failed to delete recording:', error);
    }
  }, [player]);

  return {
    isAvailable: true, // expo-audio is bundled in Expo Go for SDK 55
    state,
    duration,
    audioUri,
    isPlaying,
    startRecording,
    stopRecording,
    playAudio,
    pauseAudio,
    deleteRecording,
  };
}

