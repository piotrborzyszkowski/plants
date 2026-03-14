import { useState, useCallback } from 'react';

export type PhotoCaptureState = {
  /** URI of the captured photo (null if none taken) */
  photoUri: string | null;
  /** Whether a photo has been captured */
  hasPhoto: boolean;
};

/**
 * Hook for managing photo capture state.
 *
 * Alpha1: uses a placeholder image URI to simulate capture.
 * Swap internals for expo-camera when the real camera task lands.
 */
export function usePhotoCapture() {
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [captureCount, setCaptureCount] = useState(0);

  const takePhoto = useCallback(() => {
    // Alpha1 mock: simulate a captured photo with a placeholder URI.
    // In production, this will call Camera.takePictureAsync() and return the real URI.
    const mockUri = `mock-photo-${Date.now()}-${captureCount + 1}`;
    setPhotoUri(mockUri);
    setCaptureCount((c) => c + 1);
  }, [captureCount]);

  const retakePhoto = useCallback(() => {
    // Clear and immediately "take" a new photo
    const mockUri = `mock-photo-${Date.now()}-retake`;
    setPhotoUri(mockUri);
    setCaptureCount((c) => c + 1);
  }, []);

  const clearPhoto = useCallback(() => {
    setPhotoUri(null);
  }, []);

  return {
    photoUri,
    hasPhoto: photoUri !== null,
    takePhoto,
    retakePhoto,
    clearPhoto,
  };
}

