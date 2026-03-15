import React, { useState, useRef, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Alert,
  Linking,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useTheme } from '../theme';
import { Icon } from '../components';
import type { RootStackScreenProps } from '../navigation/types';

// Lazy-load expo-camera — native module may not be present in Expo Go
let CameraViewComponent: any = null;
let useCameraPermissionsHook: any = null;
try {
  const mod = require('expo-camera');
  CameraViewComponent = mod.CameraView;
  useCameraPermissionsHook = mod.useCameraPermissions;
} catch {
  // Expected in Expo Go; camera will show a fallback placeholder.
}

/** No-op hook when expo-camera is missing */
const noOpPermissionHook = (): [any, () => Promise<any>] => [
  null,
  async () => ({ granted: false, canAskAgain: false }),
];

const usePermissions = useCameraPermissionsHook ?? noOpPermissionHook;

type Props = RootStackScreenProps<'Camera'>;

export const CameraScreen: React.FC<Props> = () => {
  const { colors, typography, spacing, radii, shadows } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();

  const mode = route.params?.mode ?? 'have';

  // Camera state
  const [cameraPermission, requestCameraPermission] = usePermissions();
  const [facing, setFacing] = useState<'front' | 'back'>('back');
  const [capturing, setCapturing] = useState(false);
  const cameraRef = useRef<any>(null);

  // Request permission on mount if not yet determined
  React.useEffect(() => {
    if (cameraPermission === null || (!cameraPermission?.granted && cameraPermission?.canAskAgain !== false)) {
      requestCameraPermission();
    }
  }, []);

  const handleClose = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handleFlipCamera = useCallback(() => {
    setFacing((prev) => (prev === 'back' ? 'front' : 'back'));
  }, []);

  const handleCapture = useCallback(async () => {
    if (!cameraRef.current || capturing) return;

    setCapturing(true);
    try {
      const result = await cameraRef.current.takePictureAsync({
        quality: 0.8,
      });
      if (result?.uri) {
        navigation.navigate('PhotoPreview', {
          photoUri: result.uri,
          mode,
        });
      } else {
        Alert.alert(
          'Capture Failed',
          'Could not capture photo. Please try again.',
          [{ text: 'OK' }],
        );
      }
    } catch (error) {
      console.warn('Failed to take photo:', error);
      Alert.alert(
        'Capture Error',
        'Something went wrong while taking the photo.',
        [
          { text: 'Back', onPress: handleClose },
          { text: 'Retry', style: 'default' },
        ],
      );
    } finally {
      setCapturing(false);
    }
  }, [capturing, mode, navigation, handleClose]);

  const handleOpenSettings = useCallback(async () => {
    try {
      if (Platform.OS === 'ios') {
        await Linking.openURL('app-settings:');
      } else {
        await Linking.openSettings();
      }
    } catch {
      await Linking.openSettings();
    }
  }, []);

  // ── Render: Permission denied state ──
  if (cameraPermission && !cameraPermission.granted && cameraPermission.canAskAgain === false) {
    return (
      <View
        style={[
          styles.container,
          {
            backgroundColor: colors.bg,
            paddingTop: insets.top,
            paddingBottom: insets.bottom,
          },
        ]}
      >
        <View style={[styles.topBar, { paddingHorizontal: spacing.md }]}>
          <TouchableOpacity
            onPress={handleClose}
            style={[styles.controlButton, { backgroundColor: 'rgba(0,0,0,0.5)' }]}
            accessibilityRole="button"
            accessibilityLabel="Close camera"
          >
            <Icon name="close" size={24} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        <View style={styles.permissionContainer}>
          <Icon name="camera" size={64} color={colors.disabled} />
          <Text
            style={[
              typography.h3,
              { color: colors.text, textAlign: 'center', marginTop: spacing.lg },
            ]}
          >
            Camera access denied
          </Text>
          <Text
            style={[
              typography.body,
              {
                color: colors.textSecondary,
                textAlign: 'center',
                marginTop: spacing.sm,
                marginHorizontal: spacing.xl,
              },
            ]}
          >
            Grant camera permission in your device settings to capture plant photos.
          </Text>
          <View style={{ marginTop: spacing.lg, gap: spacing.sm }}>
            <TouchableOpacity
              style={[
                styles.settingsButton,
                {
                  backgroundColor: colors.primary,
                  borderRadius: radii.pill,
                  paddingVertical: spacing.ms,
                  paddingHorizontal: spacing.xl,
                },
              ]}
              onPress={handleOpenSettings}
              accessibilityRole="button"
              accessibilityLabel="Open device settings"
            >
              <Text style={[typography.button, { color: colors.textOnPrimary }]}>
                Open Settings
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.settingsButton,
                {
                  backgroundColor: 'transparent',
                  borderRadius: radii.pill,
                  paddingVertical: spacing.ms,
                  paddingHorizontal: spacing.xl,
                },
              ]}
              onPress={handleClose}
              accessibilityRole="button"
              accessibilityLabel="Go back"
            >
              <Text style={[typography.button, { color: colors.primary }]}>
                Go Back
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  }

  // ── Render: Camera not available (Expo Go) ──
  if (!CameraViewComponent) {
    return (
      <View
        style={[
          styles.container,
          {
            backgroundColor: '#000',
            paddingTop: insets.top,
            paddingBottom: insets.bottom,
          },
        ]}
      >
        <View style={[styles.topBar, { paddingHorizontal: spacing.md }]}>
          <TouchableOpacity
            onPress={handleClose}
            style={[styles.controlButton, { backgroundColor: 'rgba(255,255,255,0.2)' }]}
            accessibilityRole="button"
            accessibilityLabel="Close camera"
          >
            <Icon name="close" size={24} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        <View style={styles.permissionContainer}>
          <Icon name="camera" size={64} color="rgba(255,255,255,0.4)" />
          <Text
            style={[
              typography.h3,
              { color: '#FFFFFF', textAlign: 'center', marginTop: spacing.lg },
            ]}
          >
            Camera not available
          </Text>
          <Text
            style={[
              typography.body,
              {
                color: 'rgba(255,255,255,0.7)',
                textAlign: 'center',
                marginTop: spacing.sm,
                marginHorizontal: spacing.xl,
              },
            ]}
          >
            Camera requires a development build.{'\n'}Use a dev build to enable camera capture.
          </Text>
          <TouchableOpacity
            style={[
              styles.settingsButton,
              {
                backgroundColor: 'rgba(255,255,255,0.2)',
                borderRadius: radii.pill,
                paddingVertical: spacing.ms,
                paddingHorizontal: spacing.xl,
                marginTop: spacing.lg,
              },
            ]}
            onPress={handleClose}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <Text style={[typography.button, { color: '#FFFFFF' }]}>
              Go Back
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  // ── Render: Full-screen camera viewfinder ──
  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: '#000',
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
        },
      ]}
    >
      {/* Camera viewfinder */}
      <View style={styles.cameraWrapper}>
        {cameraPermission?.granted ? (
          <CameraViewComponent
            ref={cameraRef}
            style={StyleSheet.absoluteFill}
            facing={facing}
          />
        ) : (
          <View style={[StyleSheet.absoluteFill, styles.loadingContainer]}>
            <Icon name="camera" size={48} color="rgba(255,255,255,0.3)" />
            <Text
              style={[
                typography.bodySmall,
                { color: 'rgba(255,255,255,0.5)', marginTop: spacing.sm },
              ]}
            >
              Requesting camera access…
            </Text>
          </View>
        )}
      </View>

      {/* Top controls — close button */}
      <View
        style={[
          styles.topBar,
          {
            paddingHorizontal: spacing.md,
            position: 'absolute',
            top: insets.top + spacing.sm,
            left: 0,
            right: 0,
          },
        ]}
      >
        <TouchableOpacity
          onPress={handleClose}
          style={[styles.controlButton, { backgroundColor: 'rgba(0,0,0,0.4)' }]}
          accessibilityRole="button"
          accessibilityLabel="Close camera"
        >
          <Icon name="close" size={24} color="#FFFFFF" />
        </TouchableOpacity>

        <TouchableOpacity
          onPress={handleFlipCamera}
          style={[styles.controlButton, { backgroundColor: 'rgba(0,0,0,0.4)' }]}
          accessibilityRole="button"
          accessibilityLabel="Flip camera"
        >
          <Icon name="flipCamera" size={24} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      {/* Bottom controls — shutter button */}
      <View
        style={[
          styles.bottomBar,
          {
            paddingBottom: spacing.xl,
            position: 'absolute',
            bottom: insets.bottom,
            left: 0,
            right: 0,
          },
        ]}
      >
        <TouchableOpacity
          style={[
            styles.shutterButton,
            {
              borderColor: '#FFFFFF',
              opacity: capturing ? 0.5 : 1,
            },
          ]}
          onPress={handleCapture}
          disabled={capturing || !cameraPermission?.granted}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Capture photo"
        >
          <View style={styles.shutterInner} />
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  cameraWrapper: {
    flex: 1,
  },
  loadingContainer: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    zIndex: 10,
  },
  controlButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  bottomBar: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterButton: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 4,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'transparent',
  },
  shutterInner: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: '#FFFFFF',
  },
  permissionContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  settingsButton: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});

