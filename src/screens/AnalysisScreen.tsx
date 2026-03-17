import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  Image,
  ScrollView,
  ActivityIndicator,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { Screen, AppBar, Card, Button, Icon, Chip } from '../components';
import { usePlant, useData } from '../data';
import type { Plant } from '../models';
import type { RootStackScreenProps } from '../navigation/types';

type Props = RootStackScreenProps<'Analysis'>;

// ── Lazy-load expo-camera ────────────────────────────────────────
// Native module may not be present in Expo Go.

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

// ── Flow states ──────────────────────────────────────────────────

type FlowState = 'camera' | 'preview' | 'processing' | 'results';

// ── Mock analysis types ──────────────────────────────────────────

interface AnalysisResult {
  observations: string[];
  suggestions: string[];
  suggestedNotes: string;
  suggestedWatering: string;
  suggestedLight: string;
  suggestedOtherCare: string;
}

// ── Mock data generator ──────────────────────────────────────────

function generateMockAnalysis(plant: Plant): AnalysisResult {
  const name = plant.name || 'This plant';
  const species = plant.species || 'Unknown species';

  // Build contextual observations
  const observations: string[] = [];
  observations.push(
    `Leaf color appears healthy — ${name} shows consistent green pigmentation.`,
  );
  if (plant.watering.trim()) {
    observations.push(
      `Soil moisture looks adequate based on current watering schedule.`,
    );
  } else {
    observations.push(
      `Soil appears slightly dry — consider establishing a watering routine.`,
    );
  }
  observations.push(
    `Overall growth pattern is normal for ${species !== 'Unknown species' ? species : 'this type of plant'}.`,
  );

  // Build contextual suggestions
  const suggestions: string[] = [];
  if (!plant.watering.trim()) {
    suggestions.push(`Set up a watering schedule — every 5–7 days for most indoor plants.`);
  } else {
    suggestions.push(`Continue current watering routine — it's working well.`);
  }
  if (!plant.light.trim()) {
    suggestions.push(`Move to a spot with bright indirect light if possible.`);
  } else {
    suggestions.push(`Light conditions look good — keep the current placement.`);
  }
  suggestions.push(`Consider rotating the pot quarterly for even growth.`);

  // Build suggested field values
  const suggestedWatering = plant.watering.trim()
    ? plant.watering
    : 'Every 5–7 days, keep soil lightly moist';

  const suggestedLight = plant.light.trim()
    ? plant.light
    : 'Bright indirect light';

  const suggestedOtherCare = plant.otherCare.trim()
    ? plant.otherCare + '; Rotate pot quarterly'
    : 'Rotate pot quarterly for even growth';

  const timestamp = new Date().toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const summaryLine = `[Analysis ${timestamp}] Plant looks healthy. ${suggestions[0]}`;
  const suggestedNotes = plant.notes.trim()
    ? `${plant.notes}\n\n${summaryLine}`
    : summaryLine;

  return {
    observations,
    suggestions,
    suggestedNotes,
    suggestedWatering,
    suggestedLight,
    suggestedOtherCare,
  };
}

// ── Main screen ──────────────────────────────────────────────────

export const AnalysisScreen: React.FC<Props> = ({ navigation, route }) => {
  const { colors, typography, spacing, radii, shadows } = useTheme();
  const insets = useSafeAreaInsets();
  const plantId = route.params?.plantId;
  const { plant, loading: plantLoading } = usePlant(plantId);
  const { editPlant } = useData();

  const [flowState, setFlowState] = useState<FlowState>('camera');
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [flashEnabled, setFlashEnabled] = useState(false);
  const [saving, setSaving] = useState(false);

  // Camera
  const [cameraPermission, requestCameraPermission] = usePermissions();
  const cameraRef = useRef<any>(null);

  const analysis = useMemo(
    () => (plant ? generateMockAnalysis(plant) : null),
    [plant],
  );

  // ── Request permission on mount ──

  useEffect(() => {
    if (!cameraPermission?.granted && cameraPermission?.canAskAgain !== false) {
      requestCameraPermission();
    }
  }, []);

  // ── Simulated processing ──

  useEffect(() => {
    if (flowState !== 'processing') return;

    const timer = setTimeout(() => {
      setFlowState('results');
    }, 2000);

    return () => clearTimeout(timer);
  }, [flowState]);

  // ── Handlers ──

  const handleBack = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handleToggleFlash = useCallback(() => {
    setFlashEnabled((prev) => !prev);
  }, []);

  const handleShutter = useCallback(async () => {
    if (!cameraRef.current) return;

    try {
      const result = await cameraRef.current.takePictureAsync({
        quality: 0.8,
      });
      if (result?.uri) {
        setPhotoUri(result.uri);
        setFlowState('preview');
      }
    } catch (error) {
      console.warn('[AnalysisScreen] Capture error:', error);
    }
  }, []);

  const handleUsePhoto = useCallback(() => {
    setFlowState('processing');
  }, []);

  const handleRetake = useCallback(() => {
    setPhotoUri(null);
    setFlowState('camera');
  }, []);

  const handleTryAgain = useCallback(() => {
    requestCameraPermission();
  }, [requestCameraPermission]);

  const handleSave = useCallback(async () => {
    if (!plant || !analysis) return;
    setSaving(true);
    try {
      const updates: Record<string, any> = {
        notes: analysis.suggestedNotes,
        watering: analysis.suggestedWatering,
        light: analysis.suggestedLight,
        otherCare: analysis.suggestedOtherCare,
      };

      // Append photo if we captured one
      if (photoUri) {
        updates.photoUris = [...(plant.photoUris || []), photoUri];
      }

      await editPlant(plant.id, updates);
      navigation.goBack();
    } catch (error) {
      console.error('[AnalysisScreen] Save failed:', error);
      setSaving(false);
    }
  }, [plant, analysis, photoUri, editPlant, navigation]);

  const handleCancel = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  // ── Loading state ──

  if (plantLoading) {
    return (
      <Screen>
        <AppBar title="Analyze plant" onBack={handleBack} />
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </Screen>
    );
  }

  // ── Not found ──

  if (!plant) {
    return (
      <Screen>
        <AppBar title="Analyze plant" onBack={handleBack} />
        <View style={styles.centered}>
          <Icon name="alert" size={48} color={colors.textMuted} />
          <Text
            style={[
              typography.h3,
              { color: colors.text, marginTop: spacing.md, textAlign: 'center' },
            ]}
          >
            Plant not found
          </Text>
        </View>
      </Screen>
    );
  }

  // ── Flash toggle button for AppBar ──

  const flashAction = (
    <TouchableOpacity
      onPress={handleToggleFlash}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      accessibilityRole="button"
      accessibilityLabel={flashEnabled ? 'Turn flash off' : 'Turn flash on'}
    >
      <Icon
        name={flashEnabled ? 'flash' : 'flashOff'}
        size={24}
        color={colors.primary}
      />
    </TouchableOpacity>
  );

  // ── Camera state — live camera preview ──

  if (flowState === 'camera') {
    // Permission denied state
    const permissionDenied =
      cameraPermission && !cameraPermission.granted && cameraPermission.canAskAgain === false;

    const noCameraModule = !CameraViewComponent;

    const showPermissionError = permissionDenied || noCameraModule;

    if (showPermissionError) {
      return (
        <View style={[styles.screenContainer, { backgroundColor: colors.bg, paddingTop: insets.top }]}>
          <AppBar title="Analyze plant" onBack={handleBack} rightAction={flashAction} />
          <View style={styles.centered}>
            <Icon name="camera" size={56} color={colors.textMuted} />
            <Text
              style={[
                typography.h3,
                { color: colors.text, marginTop: spacing.lg, textAlign: 'center' },
              ]}
            >
              Camera access needed
            </Text>
            <Text
              style={[
                typography.body,
                {
                  color: colors.textSecondary,
                  marginTop: spacing.sm,
                  textAlign: 'center',
                  lineHeight: 22,
                  paddingHorizontal: spacing.lg,
                },
              ]}
            >
              {noCameraModule
                ? 'Camera requires a development build. Use a dev build to enable camera.'
                : 'Allow camera access in your device settings to take a photo of your plant.'}
            </Text>
            <View style={{ marginTop: spacing.xl }}>
              <Button
                variant="secondary"
                label="Try again"
                onPress={handleTryAgain}
              />
            </View>
          </View>
        </View>
      );
    }

    // Waiting for permission (loading/prompting)
    if (!cameraPermission?.granted) {
      return (
        <View style={[styles.screenContainer, { backgroundColor: colors.bg, paddingTop: insets.top }]}>
          <AppBar title="Analyze plant" onBack={handleBack} rightAction={flashAction} />
          <View style={styles.centered}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text
              style={[
                typography.body,
                { color: colors.textSecondary, marginTop: spacing.md, textAlign: 'center' },
              ]}
            >
              Requesting camera access…
            </Text>
          </View>
        </View>
      );
    }

    // Live camera preview
    return (
      <View style={[styles.screenContainer, { backgroundColor: '#000', paddingTop: insets.top }]}>
        <AppBar title="Analyze plant" onBack={handleBack} rightAction={flashAction} />

        {/* Camera body */}
        <View style={styles.cameraBody}>
          <CameraViewComponent
            ref={cameraRef}
            style={styles.cameraFill}
            facing="back"
            flash={flashEnabled ? 'on' : 'off'}
          />

          {/* Overlay helper text */}
          <View style={styles.overlayTextContainer} pointerEvents="none">
            <View
              style={[
                styles.overlayTextBadge,
                {
                  backgroundColor: 'rgba(0,0,0,0.5)',
                  borderRadius: radii.pill,
                  paddingHorizontal: spacing.md,
                  paddingVertical: spacing.sm,
                },
              ]}
            >
              <Text style={[typography.bodySmall, { color: '#fff', textAlign: 'center' }]}>
                Center your plant in the frame
              </Text>
            </View>
          </View>
        </View>

        {/* Bottom controls */}
        <View
          style={[
            styles.bottomBar,
            {
              paddingVertical: spacing.md,
              paddingHorizontal: spacing.screenPadding,
              paddingBottom: Math.max(insets.bottom, spacing.md),
              backgroundColor: '#000',
            },
          ]}
        >
          {/* Left: thumbnail placeholder */}
          <View style={styles.bottomSlot}>
            <View
              style={[
                styles.thumbnailContainer,
                {
                  borderRadius: radii.md,
                  backgroundColor: 'rgba(255,255,255,0.15)',
                  borderWidth: 1,
                  borderColor: 'rgba(255,255,255,0.25)',
                },
              ]}
            >
              <Icon name="image" size={20} color="rgba(255,255,255,0.5)" />
            </View>
          </View>

          {/* Center: shutter button */}
          <View style={styles.shutterColumn}>
            <TouchableOpacity
              style={[
                styles.shutterButton,
                {
                  borderColor: '#fff',
                  backgroundColor: 'transparent',
                },
              ]}
              onPress={handleShutter}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Take photo"
            >
              <View
                style={[styles.shutterInner, { backgroundColor: '#fff' }]}
              />
            </TouchableOpacity>
          </View>

          {/* Right: empty slot for symmetry */}
          <View style={styles.bottomSlot} />
        </View>
      </View>
    );
  }

  // ── Preview state — frozen frame with Use photo / Retake ──

  if (flowState === 'preview') {
    return (
      <View style={[styles.screenContainer, { backgroundColor: '#000', paddingTop: insets.top }]}>
        <AppBar title="Analyze plant" onBack={handleBack} rightAction={flashAction} />

        {/* Frozen frame */}
        <View style={styles.cameraBody}>
          {photoUri && (
            <Image
              source={{ uri: photoUri }}
              style={styles.cameraFill}
              resizeMode="cover"
            />
          )}
        </View>

        {/* Bottom actions */}
        <View
          style={[
            styles.previewActions,
            {
              paddingHorizontal: spacing.screenPadding,
              paddingVertical: spacing.lg,
              paddingBottom: Math.max(insets.bottom, spacing.lg),
              backgroundColor: '#000',
            },
          ]}
        >
          <Button
            variant="primary"
            label="Use photo"
            onPress={handleUsePhoto}
          />
          <TouchableOpacity
            onPress={handleRetake}
            style={[styles.retakeButton, { marginTop: spacing.sm }]}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Retake photo"
          >
            <Text
              style={[
                typography.button,
                { color: '#fff', textAlign: 'center' },
              ]}
            >
              Retake
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  // ── Processing state ──

  if (flowState === 'processing') {
    return (
      <Screen>
        <AppBar title="Analyze plant" onBack={handleBack} />
        <View style={styles.centered}>
          {photoUri && (
            <Image
              source={{ uri: photoUri }}
              style={[
                styles.processingImage,
                { borderRadius: radii.xl },
              ]}
              resizeMode="cover"
            />
          )}
          <ActivityIndicator
            size="large"
            color={colors.primary}
            style={{ marginTop: spacing.lg }}
          />
          <Text
            style={[
              typography.h3,
              { color: colors.text, marginTop: spacing.md, textAlign: 'center' },
            ]}
          >
            Analyzing your plant…
          </Text>
          <Text
            style={[
              typography.bodySmall,
              { color: colors.textSecondary, marginTop: spacing.sm, textAlign: 'center' },
            ]}
          >
            This won't take long.
          </Text>
        </View>
      </Screen>
    );
  }

  // ── Results state ──

  return (
    <Screen>
      <AppBar title="Analysis Results" onBack={handleBack} />
      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.scrollContent,
          {
            padding: spacing.screenPadding,
            paddingBottom: spacing.xxl,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Photo preview */}
        {photoUri && (
          <View
            style={[
              styles.photoContainer,
              {
                borderRadius: radii.xl,
                overflow: 'hidden',
                backgroundColor: colors.surfaceVariant,
              },
            ]}
          >
            <Image
              source={{ uri: photoUri }}
              style={styles.photoImage}
              resizeMode="cover"
            />
          </View>
        )}

        {/* Plant name chip */}
        <View style={[styles.chipRow, { marginTop: spacing.md, gap: spacing.sm }]}>
          <Chip label={plant.name} icon="plant" variant="primary" />
          <Chip label="Local analysis" icon="info" variant="default" />
        </View>

        {/* What we see */}
        <Card style={{ marginTop: spacing.lg }}>
          <View style={[styles.sectionHeader, { gap: spacing.sm, marginBottom: spacing.ms }]}>
            <Icon name="leaf" size={20} color={colors.primary} />
            <Text style={[typography.h3, { color: colors.text }]}>
              What we see
            </Text>
          </View>
          {analysis?.observations.map((obs, i) => (
            <View
              key={i}
              style={[styles.bulletRow, { marginBottom: spacing.sm, gap: spacing.sm }]}
            >
              <Text style={[typography.body, { color: colors.primary, lineHeight: 22 }]}>
                •
              </Text>
              <Text
                style={[
                  typography.body,
                  { color: colors.text, flex: 1, lineHeight: 22 },
                ]}
              >
                {obs}
              </Text>
            </View>
          ))}
        </Card>

        {/* Suggested updates */}
        <Card style={{ marginTop: spacing.md }}>
          <View style={[styles.sectionHeader, { gap: spacing.sm, marginBottom: spacing.ms }]}>
            <Icon name="check" size={20} color={colors.statusOk} />
            <Text style={[typography.h3, { color: colors.text }]}>
              Suggested updates
            </Text>
          </View>
          {analysis?.suggestions.map((sug, i) => (
            <View
              key={i}
              style={[styles.bulletRow, { marginBottom: spacing.sm, gap: spacing.sm }]}
            >
              <Text style={[typography.body, { color: colors.statusOk, lineHeight: 22 }]}>
                •
              </Text>
              <Text
                style={[
                  typography.body,
                  { color: colors.text, flex: 1, lineHeight: 22 },
                ]}
              >
                {sug}
              </Text>
            </View>
          ))}
        </Card>

        {/* Info note */}
        <View
          style={[
            styles.infoNote,
            {
              backgroundColor: colors.primarySoft,
              borderRadius: radii.lg,
              padding: spacing.md,
              marginTop: spacing.md,
            },
          ]}
        >
          <Text
            style={[
              typography.caption,
              { color: colors.textSecondary, textAlign: 'center' },
            ]}
          >
            Local-only analysis • No AI or backend calls • Alpha1
          </Text>
        </View>

        {/* Action buttons */}
        <View style={[styles.actions, { gap: spacing.sm, marginTop: spacing.lg }]}>
          <Button
            variant="primary"
            label={saving ? 'Saving…' : 'Save'}
            icon="check"
            onPress={handleSave}
            disabled={saving}
          />
          <Button
            variant="text"
            label="Cancel"
            onPress={handleCancel}
            disabled={saving}
          />
        </View>
      </ScrollView>
    </Screen>
  );
};

const styles = StyleSheet.create({
  screenContainer: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },

  // Camera
  cameraBody: {
    flex: 1,
    position: 'relative',
  },
  cameraFill: {
    flex: 1,
    width: '100%',
  },
  overlayTextContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingTop: 24,
    alignItems: 'center',
  },
  overlayTextBadge: {
    // dynamic styles applied inline
  },

  // Bottom bar (camera state)
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomSlot: {
    width: 72,
    alignItems: 'center',
  },
  thumbnailContainer: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  shutterColumn: {
    flex: 1,
    alignItems: 'center',
  },
  shutterButton: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 4,
    justifyContent: 'center',
    alignItems: 'center',
  },
  shutterInner: {
    width: 58,
    height: 58,
    borderRadius: 29,
  },

  // Preview state (frozen frame)
  previewActions: {
    alignItems: 'stretch',
  },
  retakeButton: {
    paddingVertical: 12,
    alignItems: 'center',
  },

  // Processing
  processingImage: {
    width: 160,
    height: 160,
  },

  // Results
  photoContainer: {
    width: '100%',
    height: 200,
  },
  photoImage: {
    width: '100%',
    height: '100%',
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  infoNote: {
    alignItems: 'center',
  },
  actions: {
    // gap applied inline
  },
});

