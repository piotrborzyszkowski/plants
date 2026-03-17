import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Image,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  TextInput,
  Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useTheme } from '../theme';
import { AppBar, Button, Tabs, Icon } from '../components';
import { useAudioRecording } from '../hooks';
import type { CaptureMode, CaptureData } from '../navigation/types';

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

const MODE_TABS = [
  { key: 'have', label: 'Have plant' },
  { key: 'want', label: 'Want plant' },
];

/** Format seconds → "0:05", "1:23", etc. */
function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export const CameraCaptureScreen: React.FC<any> = () => {
  const { colors, typography, spacing, radii, shadows } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();

  // ── State ──
  const initialMode: CaptureMode = route.params?.mode ?? 'have';
  const areaIdParam: string | undefined = route.params?.areaId;
  const [mode, setMode] = useState<CaptureMode>(initialMode);
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [textNote, setTextNote] = useState('');

  // Sync mode when route params change (tab screens stay mounted, so
  // useState's initial value is only evaluated on first mount).
  useEffect(() => {
    if (route.params?.mode) {
      setMode(route.params.mode);
    }
  }, [route.params?.mode]);

  // ── Camera ──
  const [cameraPermission, requestCameraPermission] = usePermissions();
  const cameraRef = useRef<any>(null);

  // ── Audio ──
  const audio = useAudioRecording();

  // ── Validation ──
  const hasPhoto = photoUri !== null;
  const hasAudio = audio.state === 'recorded';
  const hasText = textNote.trim().length > 0;
  const canProceed = hasPhoto || hasAudio || hasText;

  // ── Handlers ──

  const handleTakePhoto = useCallback(async () => {
    if (!cameraRef.current) return;

    try {
      const result = await cameraRef.current.takePictureAsync({
        quality: 0.8,
      });
      if (result?.uri) {
        setPhotoUri(result.uri);
      }
    } catch (error) {
      console.warn('Failed to take photo:', error);
    }
  }, []);

  const handleNext = useCallback(() => {
    if (!canProceed) return;

    const captureData: CaptureData = {
      mode,
      photo: photoUri,
      audioNote: audio.audioUri,
      textNote: textNote.trim(),
    };

    navigation.navigate('AddPlant', { captureData, areaId: areaIdParam });
  }, [canProceed, mode, photoUri, audio.audioUri, textNote, navigation, areaIdParam]);

  const handleMicPress = useCallback(() => {
    if (audio.state === 'idle') {
      audio.startRecording();
    } else if (audio.state === 'recording') {
      audio.stopRecording();
    }
  }, [audio]);

  const shutterLabel =
    mode === 'have' ? 'Take a photo of the plant' : 'Take a photo of the place';

  // ── Render: Camera Preview ──

  const renderCameraPreview = () => {
    if (photoUri) {
      return (
        <Image
          source={{ uri: photoUri }}
          style={[styles.cameraFill, { borderRadius: radii.xl }]}
          resizeMode="cover"
        />
      );
    }

    if (cameraPermission?.granted && CameraViewComponent) {
      return (
        <CameraViewComponent
          ref={cameraRef}
          style={[styles.cameraFill, { borderRadius: radii.xl }]}
          facing="back"
        />
      );
    }

    // Placeholder
    return (
      <TouchableOpacity
        style={[
          styles.cameraFill,
          styles.cameraPlaceholder,
          {
            borderRadius: radii.xl,
            backgroundColor: colors.surfaceVariant,
            borderWidth: 1,
            borderColor: colors.border,
          },
        ]}
        onPress={async () => {
          if (!cameraPermission?.granted) {
            await requestCameraPermission();
          }
        }}
        activeOpacity={0.7}
      >
        <Icon name="camera" size={48} color={colors.textMuted} />
        <Text
          style={[
            typography.bodySmall,
            { color: colors.textMuted, marginTop: spacing.sm, textAlign: 'center' },
          ]}
        >
          {!CameraViewComponent
            ? 'Camera requires a development build.\nUse a dev build to enable camera.'
            : cameraPermission?.canAskAgain !== false
              ? 'Tap to enable camera'
              : 'Camera access denied.\nGrant permission in settings.'}
        </Text>
      </TouchableOpacity>
    );
  };

  // ── Render: Audio Controls ──

  const renderAudioControls = () => {
    if (!audio.isAvailable) {
      return (
        <View
          style={[
            styles.micButton,
            {
              backgroundColor: colors.disabledBg,
              borderRadius: radii.full,
              opacity: 0.5,
            },
          ]}
        >
          <Icon name="mic" size={20} color={colors.disabled} />
          <Text style={[typography.caption, { color: colors.disabled, marginTop: 2 }]}>
            N/A
          </Text>
        </View>
      );
    }

    if (audio.state === 'idle') {
      return (
        <TouchableOpacity
          style={[
            styles.micButton,
            {
              backgroundColor: colors.primarySoft,
              borderRadius: radii.full,
            },
          ]}
          onPress={handleMicPress}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Record audio note"
        >
          <Icon name="mic" size={20} color={colors.primary} />
          <Text style={[typography.caption, { color: colors.primary, marginTop: 2 }]}>
            Say
          </Text>
        </TouchableOpacity>
      );
    }

    if (audio.state === 'recording') {
      return (
        <TouchableOpacity
          style={[
            styles.recordingButton,
            {
              backgroundColor: colors.statusErrorSoft,
              borderRadius: radii.pill,
              paddingHorizontal: spacing.md,
              paddingVertical: spacing.sm,
            },
          ]}
          onPress={handleMicPress}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Stop recording"
        >
          <View style={styles.recordingIndicator}>
            <View
              style={[styles.recordDot, { backgroundColor: colors.statusError }]}
            />
            <Text
              style={[
                typography.caption,
                { color: colors.statusError, marginLeft: spacing.xs },
              ]}
              numberOfLines={1}
            >
              {formatDuration(audio.duration)}
            </Text>
          </View>
          <Text
            style={[typography.caption, { color: colors.statusError, marginTop: 2 }]}
            numberOfLines={1}
          >
            Listening…
          </Text>
        </TouchableOpacity>
      );
    }

    // Recorded state — compact audio chip
    return (
      <View
        style={[
          styles.audioChip,
          {
            backgroundColor: colors.primarySoft,
            borderRadius: radii.pill,
            paddingHorizontal: spacing.ms,
            paddingVertical: spacing.sm,
          },
        ]}
      >
        <TouchableOpacity
          onPress={audio.isPlaying ? audio.pauseAudio : audio.playAudio}
          style={[
            styles.audioChipButton,
            {
              backgroundColor: colors.primary,
              borderRadius: radii.full,
            },
          ]}
          accessibilityRole="button"
          accessibilityLabel={audio.isPlaying ? 'Pause audio' : 'Play audio'}
        >
          <Icon
            name={audio.isPlaying ? 'pause' : 'play'}
            size={14}
            color={colors.textOnPrimary}
          />
        </TouchableOpacity>

        <Text
          style={[
            typography.caption,
            { color: colors.primary, marginHorizontal: spacing.sm, fontWeight: '500' },
          ]}
        >
          {formatDuration(audio.duration)}
        </Text>

        <TouchableOpacity
          onPress={audio.deleteRecording}
          style={[
            styles.audioChipButton,
            {
              backgroundColor: colors.statusErrorSoft,
              borderRadius: radii.full,
            },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Delete recording"
        >
          <Icon name="delete" size={14} color={colors.statusError} />
        </TouchableOpacity>
      </View>
    );
  };

  // ── Render: Bottom Bar ──

  const renderBottomBar = () => (
    <View
      style={[
        styles.bottomBar,
        {
          paddingHorizontal: spacing.screenPadding,
          paddingTop: spacing.ms,
          paddingBottom: Math.max(insets.bottom, spacing.ms),
          backgroundColor: colors.surface,
          borderTopWidth: 1,
          borderTopColor: colors.border,
        },
      ]}
    >
      {/* Left: Photo thumbnail */}
      <View style={styles.bottomSlot}>
        <TouchableOpacity
          style={[
            styles.thumbnailContainer,
            {
              borderRadius: radii.md,
              backgroundColor: colors.surfaceVariant,
              borderWidth: 1,
              borderColor: colors.border,
            },
          ]}
          onPress={() => {
            if (photoUri) {
              Alert.alert('Photo Preview', 'Full-screen preview coming soon.');
            }
          }}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="View captured photo"
        >
          {photoUri ? (
            <Image
              source={{ uri: photoUri }}
              style={[styles.thumbnail, { borderRadius: radii.md }]}
              resizeMode="cover"
            />
          ) : (
            <Icon name="image" size={20} color={colors.textMuted} />
          )}
        </TouchableOpacity>
      </View>

      {/* Center: Shutter button + label */}
      <View style={styles.shutterColumn}>
        <TouchableOpacity
          style={[
            styles.shutterButton,
            {
              borderColor: colors.primary,
              backgroundColor: colors.surface,
              ...shadows.md,
            },
          ]}
          onPress={handleTakePhoto}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Capture photo"
        >
          <View
            style={[styles.shutterInner, { backgroundColor: colors.primary }]}
          />
        </TouchableOpacity>
        <Text
          style={[
            typography.caption,
            {
              color: colors.textSecondary,
              marginTop: spacing.xs,
              textAlign: 'center',
            },
          ]}
          numberOfLines={1}
        >
          {shutterLabel}
        </Text>
      </View>

      {/* Right: Next button */}
      <View style={styles.bottomSlot}>
        <TouchableOpacity
          style={[
            styles.nextButton,
            {
              backgroundColor: canProceed ? colors.primary : colors.disabledBg,
              borderRadius: radii.pill,
            },
          ]}
          onPress={handleNext}
          disabled={!canProceed}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Next"
          accessibilityState={{ disabled: !canProceed }}
        >
          <Text
            style={[
              typography.buttonSmall,
              {
                color: canProceed ? colors.textOnPrimary : colors.disabled,
                marginRight: spacing.xs,
              },
            ]}
          >
            Next
          </Text>
          <Icon
            name="arrowRight"
            size={16}
            color={canProceed ? colors.textOnPrimary : colors.disabled}
          />
        </TouchableOpacity>
      </View>
    </View>
  );

  // ── Main Render ──

  return (
    <View style={[styles.screenContainer, { backgroundColor: colors.bg, paddingTop: insets.top }]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={0}
      >
        {/* App Bar — no back button (this is home) */}
        <AppBar
          title="Plantera"
          rightAction={
            <Button
              variant="icon"
              icon="settings"
              size="sm"
              onPress={() => {}}
              accessibilityLabel="Settings"
            />
          }
        />

        {/* Mode selector */}
        <View style={{ paddingHorizontal: spacing.screenPadding, paddingTop: spacing.sm, paddingBottom: spacing.sm }}>
          <Tabs
            tabs={MODE_TABS}
            activeKey={mode}
            onChange={(key) => setMode(key as CaptureMode)}
          />
        </View>

        {/* Camera preview — fills available space between tabs and note section */}
        <View style={[styles.cameraContainer, { marginHorizontal: spacing.screenPadding }]}>
          {renderCameraPreview()}
        </View>

        {/* Note section — fixed at bottom above the bar */}
        <View style={{ paddingHorizontal: spacing.screenPadding, paddingTop: spacing.sm, paddingBottom: spacing.sm }}>
          <Text
            style={[
              typography.bodySmall,
              {
                color: colors.textSecondary,
                marginBottom: spacing.sm,
                fontWeight: '500',
              },
            ]}
          >
            Note (optional)
          </Text>

          <View style={[styles.noteRow, { gap: spacing.sm }]}>
            {/* Audio control */}
            {audio.state !== 'recorded' ? (
              <View style={styles.audioButtonWrapper}>
                {renderAudioControls()}
              </View>
            ) : null}

            {/* Text input */}
            <View style={styles.flex}>
              <TextInput
                style={[
                  typography.body,
                  {
                    color: colors.text,
                    backgroundColor: colors.surface,
                    borderWidth: 1,
                    borderColor: colors.border,
                    borderRadius: radii.lg,
                    paddingHorizontal: spacing.md,
                    paddingVertical: spacing.sm,
                    minHeight: 44,
                    maxHeight: 80,
                    textAlignVertical: 'top',
                  },
                ]}
                placeholder="Add a note…"
                placeholderTextColor={colors.textMuted}
                value={textNote}
                onChangeText={setTextNote}
                multiline
                blurOnSubmit
                returnKeyType="done"
              />
            </View>
          </View>

          {/* Show recorded audio chip below the row */}
          {audio.state === 'recorded' ? (
            <View style={{ marginTop: spacing.sm }}>
              {renderAudioControls()}
            </View>
          ) : null}
        </View>

        {/* Bottom bar */}
        {renderBottomBar()}
      </KeyboardAvoidingView>
    </View>
  );
};

const styles = StyleSheet.create({
  screenContainer: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },

  // Camera
  cameraContainer: {
    flex: 1,
    marginVertical: 8,
    minHeight: 120,
  },
  cameraFill: {
    flex: 1,
    width: '100%',
    overflow: 'hidden',
  },
  cameraPlaceholder: {
    justifyContent: 'center',
    alignItems: 'center',
  },

  // Note section
  noteRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  audioButtonWrapper: {
    alignItems: 'center',
  },

  // Mic / record button
  micButton: {
    width: 48,
    height: 48,
    justifyContent: 'center',
    alignItems: 'center',
  },
  recordingButton: {
    minWidth: 80,
    justifyContent: 'center',
    alignItems: 'center',
  },
  recordingIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  recordDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },

  // Audio chip (recorded state)
  audioChip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'stretch',
  },
  audioChipButton: {
    width: 28,
    height: 28,
    justifyContent: 'center',
    alignItems: 'center',
  },

  // Bottom bar
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  bottomSlot: {
    width: 80,
    alignItems: 'center',
  },
  thumbnailContainer: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  thumbnail: {
    width: '100%',
    height: '100%',
  },
  shutterColumn: {
    flex: 1,
    alignItems: 'center',
  },
  shutterButton: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 3,
    justifyContent: 'center',
    alignItems: 'center',
  },
  shutterInner: {
    width: 48,
    height: 48,
    borderRadius: 24,
  },
  nextButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 16,
    minHeight: 44,
  },
});
