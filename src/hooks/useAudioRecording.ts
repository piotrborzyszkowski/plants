import { useState, useCallback, useRef, useEffect } from 'react';

export type AudioRecordingState = 'idle' | 'recording' | 'recorded';

// Lazy-load expo-av to avoid crash in Expo Go where native module is absent
let AudioModule: any = null;
try {
  AudioModule = require('expo-av').Audio;
} catch {
  console.warn('[useAudioRecording] expo-av not available — audio recording disabled.');
}

interface UseAudioRecordingReturn {
  /** Whether the native audio module is available */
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
  const [duration, setDuration] = useState(0);
  const [audioUri, setAudioUri] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);

  const recordingRef = useRef<any>(null);
  const soundRef = useRef<any>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const isAvailable = AudioModule !== null;

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      recordingRef.current?.stopAndUnloadAsync?.().catch(() => {});
      soundRef.current?.unloadAsync?.().catch(() => {});
    };
  }, []);

  const startRecording = useCallback(async () => {
    if (!AudioModule) {
      console.warn('Audio recording not available (missing native module).');
      return;
    }

    try {
      const { status } = await AudioModule.requestPermissionsAsync();
      if (status !== 'granted') return;

      await AudioModule.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });

      if (soundRef.current) {
        await soundRef.current.unloadAsync();
        soundRef.current = null;
      }

      const { recording } = await AudioModule.Recording.createAsync(
        AudioModule.RecordingOptionsPresets.HIGH_QUALITY
      );

      recordingRef.current = recording;
      setState('recording');
      setDuration(0);
      setAudioUri(null);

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
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }

      if (!recordingRef.current) return;

      await recordingRef.current.stopAndUnloadAsync();
      const uri = recordingRef.current.getURI();
      recordingRef.current = null;

      if (AudioModule) {
        await AudioModule.setAudioModeAsync({
          allowsRecordingIOS: false,
          playsInSilentModeIOS: true,
        });
      }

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
    if (!audioUri || !AudioModule) return;

    try {
      if (soundRef.current) {
        await soundRef.current.unloadAsync();
      }

      const { sound } = await AudioModule.Sound.createAsync(
        { uri: audioUri },
        { shouldPlay: true }
      );

      soundRef.current = sound;
      setIsPlaying(true);

      sound.setOnPlaybackStatusUpdate((status: any) => {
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
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }

      if (recordingRef.current) {
        await recordingRef.current.stopAndUnloadAsync().catch(() => {});
        recordingRef.current = null;
      }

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
    isAvailable,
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

