/**
 * Taking or choosing a photo, and keeping it.
 *
 * Wraps `expo-image-picker`'s camera and library flows and puts the
 * result through {@link persistPhoto}, so a caller can never
 * accidentally store a cache URI the OS is free to delete.
 *
 * The picker's own camera screen is used rather than a bespoke one:
 * for an optional attachment, the OS flow is what people expect and it
 * needs no permission choreography of ours.
 */

import { useCallback, useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import { persistPhoto } from '../storage/photoStore';

/** Matches the capture screen's quality, so photos look consistent. */
const QUALITY = 0.8;

export interface UsePhotoPickerResult {
  /** True while a picker is open or a copy is in flight. */
  isBusy: boolean;
  /** Open the camera. Resolves to a durable URI, or `null` if cancelled. */
  takePhoto: () => Promise<string | null>;
  /** Open the library. Resolves to a durable URI, or `null` if cancelled. */
  pickPhoto: () => Promise<string | null>;
}

export function usePhotoPicker(): UsePhotoPickerResult {
  const [isBusy, setIsBusy] = useState(false);

  const run = useCallback(
    async (
      launch: () => Promise<ImagePicker.ImagePickerResult>,
      requestPermission: () => Promise<ImagePicker.PermissionResponse>,
    ): Promise<string | null> => {
      setIsBusy(true);
      try {
        const permission = await requestPermission();
        if (!permission.granted) return null;

        const result = await launch();
        if (result.canceled || !result.assets.length) return null;

        return await persistPhoto(result.assets[0].uri);
      } catch (error) {
        console.warn('[usePhotoPicker] Could not get a photo:', error);
        return null;
      } finally {
        setIsBusy(false);
      }
    },
    [],
  );

  const takePhoto = useCallback(
    () =>
      run(
        () =>
          ImagePicker.launchCameraAsync({
            mediaTypes: ['images'],
            quality: QUALITY,
            allowsEditing: false,
          }),
        ImagePicker.requestCameraPermissionsAsync,
      ),
    [run],
  );

  const pickPhoto = useCallback(
    () =>
      run(
        () =>
          ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            quality: QUALITY,
            allowsEditing: false,
          }),
        // The library needs no permission on modern iOS/Android when
        // using the system picker, but asking is harmless and covers
        // the older paths.
        ImagePicker.requestMediaLibraryPermissionsAsync,
      ),
    [run],
  );

  return { isBusy, takePhoto, pickPhoto };
}
