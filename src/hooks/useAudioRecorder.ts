import { useState, useRef, useCallback, useEffect } from 'react';

export type AudioRecorderStatus = 'idle' | 'recording' | 'recorded' | 'playing';

/**
 * Hook for managing audio recording state machine.
 *
 * States: idle → recording → recorded ↔ playing
 *         recorded → idle (via delete)
 *
 * Alpha1: recording is simulated with a timer.
 * Swap internals for expo-av when real audio recording lands.
 */
export function useAudioRecorder() {
  const [status, setStatus] = useState<AudioRecorderStatus>('idle');
  const [duration, setDuration] = useState(0);
  const [audioUri, setAudioUri] = useState<string | null>(null);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const playbackTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [playbackPosition, setPlaybackPosition] = useState(0);

  // Clean up timers on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (playbackTimerRef.current) clearInterval(playbackTimerRef.current);
    };
  }, []);

  const startRecording = useCallback(() => {
    setStatus('recording');
    setDuration(0);
    setAudioUri(null);

    // Simulate recording timer (counts up every second)
    timerRef.current = setInterval(() => {
      setDuration((d) => d + 1);
    }, 1000);
  }, []);

  const stopRecording = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    // Alpha1 mock: generate a fake audio URI
    setAudioUri(`mock-audio-${Date.now()}`);
    setStatus('recorded');
  }, []);

  const playRecording = useCallback(() => {
    if (status !== 'recorded') return;
    setStatus('playing');
    setPlaybackPosition(0);

    // Simulate playback by counting up to the recorded duration
    playbackTimerRef.current = setInterval(() => {
      setPlaybackPosition((pos) => {
        if (pos + 1 >= duration) {
          // Playback finished
          if (playbackTimerRef.current) {
            clearInterval(playbackTimerRef.current);
            playbackTimerRef.current = null;
          }
          setStatus('recorded');
          return 0;
        }
        return pos + 1;
      });
    }, 1000);
  }, [status, duration]);

  const stopPlayback = useCallback(() => {
    if (playbackTimerRef.current) {
      clearInterval(playbackTimerRef.current);
      playbackTimerRef.current = null;
    }
    setPlaybackPosition(0);
    setStatus('recorded');
  }, []);

  const deleteRecording = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (playbackTimerRef.current) {
      clearInterval(playbackTimerRef.current);
      playbackTimerRef.current = null;
    }
    setStatus('idle');
    setDuration(0);
    setAudioUri(null);
    setPlaybackPosition(0);
  }, []);

  /**
   * Format seconds as MM:SS
   */
  const formatTime = (seconds: number): string => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  return {
    status,
    duration,
    durationFormatted: formatTime(duration),
    audioUri,
    hasRecording: audioUri !== null,
    playbackPosition,
    playbackFormatted: formatTime(playbackPosition),
    startRecording,
    stopRecording,
    playRecording,
    stopPlayback,
    deleteRecording,
  };
}

