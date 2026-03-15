import { useState, useCallback, useRef, useEffect } from 'react';
import { Audio } from 'expo-av';

export type AudioRecordingState = 'idle' | 'recording' | 'recorded';

interface UseAudioRecordingReturn {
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
  const [duration, setDuration] = useState(0);
  const [audioUri, setAudioUri] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);

  const recordingRef = useRef<Audio.Recording | null>(null);
  const soundRef = useRef<Audio.Sound | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      recordingRef.current?.stopAndUnloadAsync().catch(() => {});
      soundRef.current?.unloadAsync().catch(() => {});
    };
  }, []);

  const startRecording = useCallback(async () => {
    try {
      // Request permission
      const { status } = await Audio.requestPermissionsAsync();
      if (status !== 'granted') {
        return;
      }

      // Configure audio mode for recording
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });

      // Unload any previous sound
      if (soundRef.current) {
        await soundRef.current.unloadAsync();
        soundRef.current = null;
      }

      // Start recording
      const { recording } = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY
      );

      recordingRef.current = recording;
      setState('recording');
      setDuration(0);
      setAudioUri(null);

      // Start duration timer
      const startTime = Date.now();
      timerRef.current = setInterval(() => {
        setDuration(Math.floor((Date.now() - startTime) / 1000));
      }, 500);
    } catch (error) {
      console.warn('Failed to start recording:', error);
    }
  }, []);

  const stopRecording = useCallback(async () => {
    try {
      // Stop timer
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }

      if (!recordingRef.current) return;

      await recordingRef.current.stopAndUnloadAsync();
      const uri = recordingRef.current.getURI();
      recordingRef.current = null;

      // Restore audio mode for playback
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: false,
        playsInSilentModeIOS: true,
      });

      if (uri) {
        setAudioUri(uri);
        setState('recorded');
      } else {
        setState('idle');
      }
    } catch (error) {
      console.warn('Failed to stop recording:', error);
      setState('idle');
    }
  }, []);

  const playAudio = useCallback(async () => {
    if (!audioUri) return;

    try {
      // Unload previous sound instance if any
      if (soundRef.current) {
        await soundRef.current.unloadAsync();
      }

      const { sound } = await Audio.Sound.createAsync(
        { uri: audioUri },
        { shouldPlay: true }
      );

      soundRef.current = sound;
      setIsPlaying(true);

      // Listen for playback completion
      sound.setOnPlaybackStatusUpdate((status) => {
        if (status.isLoaded && status.didJustFinish) {
          setIsPlaying(false);
        }
      });
    } catch (error) {
      console.warn('Failed to play audio:', error);
      setIsPlaying(false);
    }
  }, [audioUri]);

  const pauseAudio = useCallback(async () => {
    try {
      if (soundRef.current) {
        await soundRef.current.pauseAsync();
      }
      setIsPlaying(false);
    } catch (error) {
      console.warn('Failed to pause audio:', error);
    }
  }, []);

  const deleteRecording = useCallback(async () => {
    try {
      // Stop timer if running
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }

      // Stop and unload recording if active
      if (recordingRef.current) {
        await recordingRef.current.stopAndUnloadAsync().catch(() => {});
        recordingRef.current = null;
      }

      // Unload sound if loaded
      if (soundRef.current) {
        await soundRef.current.unloadAsync().catch(() => {});
        soundRef.current = null;
      }

      setAudioUri(null);
      setDuration(0);
      setIsPlaying(false);
      setState('idle');
    } catch (error) {
      console.warn('Failed to delete recording:', error);
    }
  }, []);

  return {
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

