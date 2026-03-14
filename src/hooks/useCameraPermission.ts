import { useState, useCallback } from 'react';
import { Linking, Platform } from 'react-native';

export type CameraPermissionStatus = 'undetermined' | 'granted' | 'denied';

/**
 * Lightweight camera permission hook for Alpha1.
 *
 * Until expo-camera is installed, this provides the UI contract
 * (status + requestPermission) so the Home screen can render the
 * correct state.  Once the real camera task lands, swap the internals
 * for `Camera.requestCameraPermissionsAsync()`.
 */
export function useCameraPermission() {
  const [status, setStatus] = useState<CameraPermissionStatus>('undetermined');

  const requestPermission = useCallback(async () => {
    // Open OS settings so the user can grant camera access.
    // The real implementation will call Camera.requestCameraPermissionsAsync()
    // and update status based on the actual response.
    try {
      if (Platform.OS === 'ios') {
        await Linking.openURL('app-settings:');
      } else {
        await Linking.openSettings();
      }
    } catch {
      // Fallback: open generic settings
      await Linking.openSettings();
    }
  }, []);

  /**
   * Simulate granting permission (for development/testing).
   * Remove once real permission API is wired.
   */
  const grantForDemo = useCallback(() => {
    setStatus('granted');
  }, []);

  /**
   * Simulate denying permission (for development/testing).
   * Remove once real permission API is wired.
   */
  const denyForDemo = useCallback(() => {
    setStatus('denied');
  }, []);

  return {
    status,
    requestPermission,
    /** Dev-only helpers — will be removed when expo-camera is integrated */
    grantForDemo,
    denyForDemo,
  };
}

