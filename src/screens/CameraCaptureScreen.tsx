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
  ActivityIndicator,
  Modal,
  ScrollView,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useTheme } from '../theme';
import { AppBar, Button, Tabs, Icon } from '../components';
import { useAudioRecording } from '../hooks';
import { useAreas, useAuth } from '../data';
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

  const { areas } = useAreas();
  const { status: authStatus, isAuthenticated } = useAuth();

  // Signed in → account overview (sign-out lives there); signed out →
  // sign-in / sign-up modal. While the session is still being restored,
  // do nothing rather than risk sending a user with a valid stored
  // session to the Auth modal.
  const handleAccount = useCallback(() => {
    if (authStatus === 'restoring') return;
    if (authStatus === 'signedIn') {
      navigation.navigate('Account');
    } else {
      navigation.navigate('Auth');
    }
  }, [authStatus, navigation]);

  // ── State ──
  const initialMode: CaptureMode = route.params?.mode ?? 'have';
  const areaIdParam: string | undefined = route.params?.areaId;
  const [mode, setMode] = useState<CaptureMode>(initialMode);
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [textNote, setTextNote] = useState('');
  const [isPicking, setIsPicking] = useState(false);

  // ── Area selector (Want plant only) ──
  const [targetAreaId, setTargetAreaId] = useState<string | null>(null);
  const [showAreaSheet, setShowAreaSheet] = useState(false);

  // Reset to "Any" if the selected area is deleted while on this screen
  useEffect(() => {
    if (targetAreaId && !areas.find((a) => a.id === targetAreaId)) {
      setTargetAreaId(null);
    }
  }, [areas, targetAreaId]);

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
  // In want mode the spot is the subject, so a chosen area is enough on
  // its own — requiring a photo would contradict the screen's own copy.
  const canProceed =
    hasPhoto || hasAudio || hasText || (mode === 'want' && !!targetAreaId);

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

  const handlePickFromGallery = useCallback(async () => {
    setIsPicking(true);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.8,
        allowsEditing: false,
      });

      if (!result.canceled && result.assets.length > 0) {
        setPhotoUri(result.assets[0].uri);
      }
    } catch (error) {
      console.warn('Failed to pick from gallery:', error);
    } finally {
      setIsPicking(false);
    }
  }, []);

  const handleRetake = useCallback(() => {
    setPhotoUri(null);
  }, []);

  const handleNext = useCallback(() => {
    if (!canProceed) return;

    const captureData: CaptureData = {
      mode,
      photo: photoUri,
      audioNote: audio.audioUri,
      textNote: textNote.trim(),
      targetAreaId: mode === 'want' ? targetAreaId : null,
    };

    navigation.navigate('PlantSuggestions', { captureData });
  }, [canProceed, mode, photoUri, audio.audioUri, textNote, targetAreaId, navigation]);

  const handleMicPress = useCallback(() => {
    if (audio.state === 'idle') {
      audio.startRecording();
    } else if (audio.state === 'recording') {
      audio.stopRecording();
    }
  }, [audio]);

  const shutterLabel =
    mode === 'have' ? 'Take a photo of the plant' : 'Take a photo of the place (optional)';

  // ── Render: Camera Preview ──

  const renderCameraPreview = () => {
    if (photoUri) {
      return (
        <View style={[styles.cameraFill, { borderRadius: radii.xl, overflow: 'hidden' }]}>
          <Image
            source={{ uri: photoUri }}
            style={styles.cameraFill}
            resizeMode="cover"
          />
          {/* Retake overlay button on the preview */}
          <View style={styles.previewOverlay}>
            <TouchableOpacity
              style={[
                styles.retakeOverlayButton,
                {
                  backgroundColor: 'rgba(0,0,0,0.55)',
                  borderRadius: radii.pill,
                  paddingHorizontal: spacing.md,
                  paddingVertical: spacing.sm,
                },
              ]}
              onPress={handleRetake}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Retake photo"
            >
              <Icon name="camera" size={16} color="#fff" />
              <Text style={[typography.buttonSmall, { color: '#fff', marginLeft: spacing.xs }]}>
                Retake
              </Text>
            </TouchableOpacity>
          </View>
        </View>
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

    // Placeholder — camera not available (simulator) or permission not yet granted
    return (
      <View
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
      >
        <Icon name="camera" size={48} color={colors.textMuted} />
        <Text
          style={[
            typography.bodySmall,
            { color: colors.textMuted, marginTop: spacing.sm, textAlign: 'center' },
          ]}
        >
          {!CameraViewComponent
            ? 'Camera not available in simulator.'
            : cameraPermission?.canAskAgain !== false
              ? 'Tap below to enable camera'
              : 'Camera access denied.\nGrant permission in settings.'}
        </Text>

        {/* Gallery fallback — especially useful in simulator */}
        <TouchableOpacity
          style={[
            styles.galleryFallbackButton,
            {
              backgroundColor: colors.primary,
              borderRadius: radii.pill,
              paddingHorizontal: spacing.lg,
              paddingVertical: spacing.ms,
              marginTop: spacing.lg,
            },
          ]}
          onPress={handlePickFromGallery}
          disabled={isPicking}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Choose photo from gallery"
        >
          {isPicking ? (
            <ActivityIndicator size="small" color={colors.textOnPrimary} />
          ) : (
            <>
              <Icon name="image" size={18} color={colors.textOnPrimary} />
              <Text
                style={[
                  typography.buttonSmall,
                  { color: colors.textOnPrimary, marginLeft: spacing.sm },
                ]}
              >
                Choose from Gallery
              </Text>
            </>
          )}
        </TouchableOpacity>

        {!CameraViewComponent ? null : (
          <TouchableOpacity
            style={{ marginTop: spacing.md }}
            onPress={async () => {
              if (!cameraPermission?.granted) {
                await requestCameraPermission();
              }
            }}
            activeOpacity={0.7}
          >
            <Text
              style={[
                typography.bodySmall,
                { color: colors.primary, textDecorationLine: 'underline' },
              ]}
            >
              {cameraPermission?.canAskAgain !== false
                ? 'Enable camera instead'
                : 'Open settings to grant camera access'}
            </Text>
          </TouchableOpacity>
        )}
      </View>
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
          accessibilityLabel={
            mode === 'have'
              ? 'Record a note about your plant'
              : 'Record what you want to grow'
          }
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

  // ── Render: Area Row (Want plant only) ──

  const selectedAreaName = targetAreaId
    ? areas.find((a) => a.id === targetAreaId)?.name ?? 'Any'
    : 'Any';

  const renderAreaRow = () => {
    if (mode !== 'want') return null;

    const hasAreas = areas.length > 0;

    return (
      <View style={{ paddingHorizontal: spacing.screenPadding, marginTop: spacing.sm, marginBottom: spacing.ms }}>
        <Text style={[typography.caption, { color: colors.textSecondary, marginBottom: spacing.xs }]}>
          Where is this for?
        </Text>
        <TouchableOpacity
          style={[
            styles.areaRowContainer,
            {
              backgroundColor: colors.surface,
              borderWidth: 1,
              borderColor: colors.border,
              borderRadius: radii.lg,
              paddingHorizontal: spacing.md,
            },
          ]}
          activeOpacity={0.7}
          onPress={() => setShowAreaSheet(true)}
          accessibilityRole="button"
          accessibilityLabel={`Area: ${selectedAreaName}. Tap to change.`}
        >
          <Text
            style={[typography.body, { color: colors.text, flex: 1 }]}
            numberOfLines={1}
          >
            {selectedAreaName}
          </Text>
          <Icon name="chevronRight" size={18} color={colors.textMuted} />
        </TouchableOpacity>
        <Text
          style={[
            typography.caption,
            { color: colors.textMuted, marginTop: spacing.xs },
          ]}
        >
          {hasAreas
            ? 'An area describes a spot better than a photo can. The photo below is optional, and shows the place.'
            : 'You can create areas in My plants. Otherwise, photograph the spot below.'}
        </Text>
      </View>
    );
  };

  // ── Render: Area Picker Bottom Sheet ──

  const renderAreaPickerSheet = () => (
    <Modal
      visible={showAreaSheet}
      animationType="slide"
      transparent
      onRequestClose={() => setShowAreaSheet(false)}
    >
      <TouchableOpacity
        style={{
          flex: 1,
          backgroundColor: colors.overlay,
          justifyContent: 'flex-end',
        }}
        activeOpacity={1}
        onPress={() => setShowAreaSheet(false)}
      >
        <TouchableOpacity
          activeOpacity={1}
          onPress={() => {}}
          style={{
            backgroundColor: colors.surface,
            borderTopLeftRadius: radii.xl,
            borderTopRightRadius: radii.xl,
            paddingTop: spacing.lg,
            paddingBottom: Math.max(insets.bottom, spacing.lg),
            maxHeight: '60%',
          }}
        >
          {/* Handle indicator */}
          <View
            style={{
              alignSelf: 'center',
              width: 40,
              height: 4,
              borderRadius: 2,
              backgroundColor: colors.border,
              marginBottom: spacing.md,
            }}
          />

          {/* Header */}
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingHorizontal: spacing.lg,
              marginBottom: spacing.md,
            }}
          >
            <Text style={[typography.h3, { color: colors.text }]}>
              Choose area
            </Text>
            <TouchableOpacity
              onPress={() => setShowAreaSheet(false)}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              accessibilityRole="button"
              accessibilityLabel="Close"
            >
              <Icon name="close" size={22} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {/* Area list */}
          <ScrollView
            showsVerticalScrollIndicator={false}
            bounces={false}
            style={{ paddingHorizontal: spacing.lg }}
          >
            {/* "Any" option */}
            {renderAreaPickerItem(null, 'Any', targetAreaId === null)}

            {areas.map((area) =>
              renderAreaPickerItem(area.id, area.name, targetAreaId === area.id),
            )}

            <View style={{ height: spacing.sm }} />
          </ScrollView>
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );

  const renderAreaPickerItem = (
    areaId: string | null,
    label: string,
    isSelected: boolean,
  ) => (
    <TouchableOpacity
      key={areaId ?? '_any'}
      style={[
        styles.areaPickerRow,
        {
          backgroundColor: isSelected ? colors.primarySoft : 'transparent',
          borderRadius: radii.md,
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.ms,
          marginBottom: spacing.xs,
        },
      ]}
      activeOpacity={0.7}
      onPress={() => {
        setTargetAreaId(areaId);
        setShowAreaSheet(false);
      }}
      accessibilityRole="radio"
      accessibilityState={{ selected: isSelected }}
      accessibilityLabel={label}
    >
      <View
        style={[
          styles.areaRadioOuter,
          {
            borderColor: isSelected ? colors.primary : colors.border,
          },
        ]}
      >
        {isSelected && (
          <View
            style={[
              styles.areaRadioFill,
              { backgroundColor: colors.primary },
            ]}
          />
        )}
      </View>
      <Text
        style={[
          typography.body,
          { color: colors.text, marginLeft: spacing.sm, flex: 1 },
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );

  // ── Render: Bottom Bar ──

  const renderBottomBar = () => {
    // Preview mode — photo captured: show Retake (left), info (center), Use Photo (right)
    if (hasPhoto) {
      return (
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
          {/* Left: Retake */}
          <View style={styles.bottomSlot}>
            <TouchableOpacity
              style={[
                styles.retakeButton,
                {
                  backgroundColor: colors.surfaceVariant,
                  borderRadius: radii.pill,
                  borderWidth: 1,
                  borderColor: colors.border,
                },
              ]}
              onPress={handleRetake}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Retake photo"
            >
              <Icon name="camera" size={16} color={colors.text} />
              <Text
                style={[
                  typography.caption,
                  { color: colors.text, marginLeft: spacing.xs, fontWeight: '600' },
                ]}
                numberOfLines={1}
              >
                Retake
              </Text>
            </TouchableOpacity>
          </View>

          {/* Center: Photo captured indicator */}
          <View style={styles.shutterColumn}>
            <Text
              style={[
                typography.caption,
                { color: colors.textSecondary, textAlign: 'center' },
              ]}
              numberOfLines={1}
            >
              Photo captured ✓
            </Text>
          </View>

          {/* Right: Use Photo / Next */}
          <View style={styles.bottomSlot}>
            <TouchableOpacity
              style={[
                styles.nextButton,
                {
                  backgroundColor: colors.primary,
                  borderRadius: radii.pill,
                },
              ]}
              onPress={handleNext}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Use photo and continue"
            >
              <Text
                style={[
                  typography.buttonSmall,
                  { color: colors.textOnPrimary, marginRight: spacing.xs },
                ]}
              >
                Next
              </Text>
              <Icon name="arrowRight" size={16} color={colors.textOnPrimary} />
            </TouchableOpacity>
          </View>
        </View>
      );
    }

    // Capture mode — no photo yet: show Gallery (left), Shutter (center), Next (right)
    return (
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
        {/* Left: Gallery pick */}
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
            onPress={handlePickFromGallery}
            disabled={isPicking}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Choose photo from gallery"
          >
            {isPicking ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <Icon name="image" size={20} color={colors.primary} />
            )}
          </TouchableOpacity>
          <Text
            style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}
            numberOfLines={1}
          >
            Gallery
          </Text>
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
  };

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
            <TouchableOpacity
              onPress={handleAccount}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel={isAuthenticated ? 'Your account' : 'Sign in'}
            >
              <Icon
                name="account"
                size={28}
                color={isAuthenticated ? colors.primary : colors.textSecondary}
              />
            </TouchableOpacity>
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

        {/* Where this is for — the leading question in want mode, since
            the area describes the spot better than a photo can. */}
        {renderAreaRow()}

        {/* Camera preview — fills available space between tabs and note section */}
        <View style={[styles.cameraContainer, { marginHorizontal: spacing.screenPadding }]}>
          {renderCameraPreview()}
        </View>

        {/* The note section — fixed at bottom above the bar.

            What it collects differs by mode, which the heading has to
            say. In have mode the photo and the note are both about the
            plant. In want mode they are about different things: the
            photo above shows the *place*, and the note is where the
            user says what they want growing in it ("evergreen", "won't
            need watering"). That split is the contract's own — the spot
            travels as `placement` and a photo of the place, what the
            user wants travels as `textNote` (see SuggestPlantsRequest)
            — so a heading reading "describe the spot" over this row
            asks for the wrong thing twice over. */}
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
            {mode === 'have'
              ? 'Show or describe your plant'
              : 'What do you want to grow?'}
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
                placeholder={
                  mode === 'have'
                    ? 'Add a note…'
                    : 'e.g. evergreen, low watering, flowers in summer'
                }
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

      {/* Area picker bottom sheet */}
      {renderAreaPickerSheet()}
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

  // Preview overlay
  previewOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'flex-end',
    alignItems: 'flex-start',
    padding: 12,
  },
  retakeOverlayButton: {
    flexDirection: 'row',
    alignItems: 'center',
  },

  // Retake button in bottom bar
  retakeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
    minHeight: 36,
  },

  // Gallery fallback in placeholder
  galleryFallbackButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Area row
  areaRowContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 46,
  },

  // Area picker bottom sheet
  areaPickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  areaRadioOuter: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    justifyContent: 'center',
    alignItems: 'center',
  },
  areaRadioFill: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
});
