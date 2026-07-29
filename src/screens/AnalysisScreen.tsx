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
import { Screen, AppBar, Card, Button, Icon, Chip, AuthGate } from '../components';
import { usePlant, useData, useArea, useConditions, useAuth, useSubscription } from '../data';
import type { CareOverrides, Plant } from '../models';
import {
  analyzePlant,
  areaToPlacement,
  buildCareSnapshot,
  effectiveCadence,
  effectiveLight,
  fetchPlantProfile,
} from '../services';
import type { PlantAnalysis } from '../services';
import { describeSuggestionError, usePhotoPicker } from '../hooks';
import { persistPhoto } from '../storage';
import { environment } from '../config';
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
  suggestedCare: CareOverrides;
}

/** Local copy of what the AI returned, plus the notes line to store. */
interface AnalysisState {
  ai: PlantAnalysis;
  suggestedNotes: string;
}

// ── Mock data generator ──────────────────────────────────────────

/**
 * What to store from a check: the notes line, and the care fields the
 * plant is still missing.
 *
 * The analysis only ever *fills gaps* — it must not overwrite a cadence
 * the owner or a profile already established, which is what makes it
 * safe to accept without reviewing every field.
 */
function buildResult(plant: Plant, ai: PlantAnalysis): AnalysisResult {
  const cadence = effectiveCadence(plant);
  const light = effectiveLight(plant);

  const suggestedCare: CareOverrides = {
    ...(plant.careOverrides ?? {}),
    ...(cadence
      ? {}
      : { watering: { patternType: 'EVERY_N_DAYS' as const, everyNDays: 7 } }),
    ...(light ? {} : { light: 'bright_indirect' as const }),
  };

  const timestamp = new Date().toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const headline = ai.observations[0] ?? 'Checked against a photo.';
  const summaryLine = `[Checked ${timestamp}] ${headline}`;
  const suggestedNotes = plant.notes.trim()
    ? `${plant.notes}\n\n${summaryLine}`
    : summaryLine;

  return {
    observations: ai.observations,
    suggestions: ai.suggestions,
    suggestedNotes,
    suggestedCare,
  };
}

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

  const { area } = useArea(plant?.areaId ?? undefined);
  const { conditionsForArea } = useConditions();
  const conditions = conditionsForArea(area);
  const photoPicker = usePhotoPicker();

  /** Result of the real call; the mock fills it when AI is off. */
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
  const [aiResult, setAiResult] = useState<PlantAnalysis | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  /** Set while the corrected identity is being applied. */
  const [applyingIdentity, setApplyingIdentity] = useState(false);

  // ── Request permission on mount ──

  useEffect(() => {
    if (!cameraPermission?.granted && cameraPermission?.canAskAgain !== false) {
      requestCameraPermission();
    }
  }, []);

  // ── The real check ──

  useEffect(() => {
    if (flowState !== 'processing' || !plant) return;

    let cancelled = false;
    setAnalysisError(null);

    analyzePlant({ plant, photoUri, area, conditions })
      .then((result) => {
        if (cancelled) return;
        setAiResult(result);
        setAnalysis(buildResult(plant, result));
        setFlowState('results');
      })
      .catch((error) => {
        if (cancelled) return;
        setAnalysisError(
          describeSuggestionError(error, "Couldn't check this plant just now."),
        );
        setFlowState('results');
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  const handlePickFromGallery = useCallback(async () => {
    const uri = await photoPicker.pickPhoto();
    if (uri) {
      setPhotoUri(uri);
      setFlowState('preview');
    }
  }, [photoPicker]);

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

  /**
   * Take the model's identity over the stored one.
   *
   * Always asked, never automatic — even at very high certainty. The
   * profile is refetched for the new identity, because care for the
   * wrong plant is the whole problem this catches. The user's own
   * overrides are untouched: those were their decisions, not the
   * model's.
   */
  const handleAcceptIdentity = useCallback(async () => {
    if (!plant || !aiResult?.candidate) return;
    setApplyingIdentity(true);
    try {
      const candidate = aiResult.candidate;
      const placement = areaToPlacement(area?.conditions) ?? undefined;
      const { profile } = await fetchPlantProfile(
        { identity: candidate.identity },
        conditions ?? undefined,
        placement,
      );

      await editPlant(plant.id, {
        name: candidate.identity.commonName,
        species: candidate.identity.botanicalName,
        identity: candidate.identity,
        care: buildCareSnapshot(profile, conditions, placement),
      });
      setAiResult({ ...aiResult, identityAgrees: true });
    } catch (error) {
      setAnalysisError(
        describeSuggestionError(error, "Couldn't update this plant's details."),
      );
    } finally {
      setApplyingIdentity(false);
    }
  }, [plant, aiResult, area?.conditions, conditions, editPlant]);

  const handleSave = useCallback(async () => {
    if (!plant || !analysis) return;
    setSaving(true);
    try {
      const updates: Record<string, any> = {
        notes: analysis.suggestedNotes,
        careOverrides: analysis.suggestedCare,
      };

      // Camera URIs live in the OS cache, which gets purged.
      if (photoUri) {
        const durable = await persistPhoto(photoUri);
        updates.photoUris = [...(plant.photoUris || []), durable];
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

  const { isAuthenticated } = useAuth();
  const { isSubscribed } = useSubscription();
  const needsAccount = environment.features.aiAnalysis && !(isAuthenticated && isSubscribed);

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

  // ── Flash toggle button for AppBar (circular, soft green, 32×32) ──

  const flashAction = (
    <TouchableOpacity
      onPress={handleToggleFlash}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      accessibilityRole="button"
      accessibilityLabel={flashEnabled ? 'Turn flash off' : 'Turn flash on'}
      style={[
        styles.flashToggle,
        { backgroundColor: colors.primarySoft },
      ]}
    >
      <Icon
        name={flashEnabled ? 'flash' : 'flashOff'}
        size={18}
        color={colors.primary}
      />
    </TouchableOpacity>
  );

  // Checking a plant is an AI call, so it needs an account and a
  // subscription — the same gate as identify and suggest.
  if (needsAccount) {
    return (
      <Screen>
        <AppBar title="Check this plant" onBack={handleBack} />
        <AuthGate
          reason="Checking a plant against a photo is part of Plantera Premium."
          onCancel={handleBack}
        >
          <View />
        </AuthGate>
      </Screen>
    );
  }

  // ── Camera state — live camera preview (card-based layout) ──

  if (flowState === 'camera') {
    const permissionDenied =
      cameraPermission && !cameraPermission.granted && cameraPermission.canAskAgain === false;
    const noCameraModule = !CameraViewComponent;
    const showPermissionError = permissionDenied || noCameraModule;

    // Permission denied — message inside the camera card slot
    if (showPermissionError) {
      return (
        <View style={[styles.screenContainer, { backgroundColor: colors.bg, paddingTop: insets.top }]}>
          <AppBar title="Analyze plant" onBack={handleBack} rightAction={flashAction} />

          {/* Camera card slot — permission error */}
          <View style={[styles.cameraCard, { marginHorizontal: spacing.screenPadding }]}>
            <View
              style={[
                styles.cameraCardInner,
                {
                  borderRadius: radii.xl,
                  backgroundColor: colors.surfaceVariant,
                },
              ]}
            >
              <Icon name="camera" size={48} color={colors.textMuted} />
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
              <View style={{ marginTop: spacing.xl, gap: spacing.sm }}>
                {/* Denying the camera must not close off the flow —
                    a photo from the library works just as well. */}
                <Button
                  variant="primary"
                  label="Choose from library"
                  icon="image"
                  onPress={handlePickFromGallery}
                  disabled={photoPicker.isBusy}
                />
                <Button
                  variant="secondary"
                  label="Try again"
                  onPress={handleTryAgain}
                />
              </View>
            </View>
          </View>

          {/* Empty bottom — maintain safe area spacing */}
          <View style={{ paddingBottom: Math.max(insets.bottom, spacing.md) }} />
        </View>
      );
    }

    // Waiting for permission (loading inside the card slot)
    if (!cameraPermission?.granted) {
      return (
        <View style={[styles.screenContainer, { backgroundColor: colors.bg, paddingTop: insets.top }]}>
          <AppBar title="Analyze plant" onBack={handleBack} rightAction={flashAction} />

          <View style={[styles.cameraCard, { marginHorizontal: spacing.screenPadding }]}>
            <View
              style={[
                styles.cameraCardInner,
                {
                  borderRadius: radii.xl,
                  backgroundColor: colors.surfaceVariant,
                },
              ]}
            >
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

          <View style={{ paddingBottom: Math.max(insets.bottom, spacing.md) }} />
        </View>
      );
    }

    // Live camera preview — card-based layout matching Capture tab
    return (
      <View style={[styles.screenContainer, { backgroundColor: colors.bg, paddingTop: insets.top }]}>
        <AppBar title="Analyze plant" onBack={handleBack} rightAction={flashAction} />

        {/* Camera card — live preview */}
        <View style={[styles.cameraCard, { marginHorizontal: spacing.screenPadding }]}>
          <View style={{ flex: 1, borderRadius: radii.xl, overflow: 'hidden', backgroundColor: '#000' }}>
            <CameraViewComponent
              ref={cameraRef}
              style={styles.cameraFill}
              facing="back"
              flash={flashEnabled ? 'on' : 'off'}
            />

            {/* Overlay helper text inside the card */}
            <View style={styles.overlayTextContainer} pointerEvents="none">
              <Text
                style={[
                  typography.bodySmall,
                  {
                    color: 'rgba(255,255,255,0.7)',
                    textAlign: 'center',
                    textShadowColor: 'rgba(0,0,0,0.4)',
                    textShadowOffset: { width: 0, height: 1 },
                    textShadowRadius: 3,
                  },
                ]}
              >
                Center your plant in the frame
              </Text>
            </View>
          </View>
        </View>

        {/* Bottom controls — matches Capture tab bottom bar */}
        <View
          style={[
            styles.bottomBar,
            {
              paddingVertical: spacing.md,
              paddingHorizontal: spacing.screenPadding,
              paddingBottom: Math.max(insets.bottom, spacing.md),
              backgroundColor: colors.surface,
              borderTopWidth: 1,
              borderTopColor: colors.border,
            },
          ]}
        >
          {/* Left: Gallery button — same affordance as the home
              capture screen, and previously a dead icon here. */}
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
              disabled={photoPicker.isBusy}
              accessibilityRole="button"
              accessibilityLabel="Choose a photo from your library"
            >
              <Icon name="image" size={20} color={colors.primary} />
            </TouchableOpacity>
          </View>

          {/* Center: Shutter button + helper text */}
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
              onPress={handleShutter}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Take photo"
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
              Take a photo of the plant
            </Text>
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
      <View style={[styles.screenContainer, { backgroundColor: colors.bg, paddingTop: insets.top }]}>
        <AppBar title="Analyze plant" onBack={handleBack} rightAction={flashAction} />

        {/* Camera card — frozen frame */}
        <View style={[styles.cameraCard, { marginHorizontal: spacing.screenPadding }]}>
          <View style={{ flex: 1, borderRadius: radii.xl, overflow: 'hidden', backgroundColor: '#000' }}>
            {photoUri && (
              <Image
                source={{ uri: photoUri }}
                style={styles.cameraFill}
                resizeMode="cover"
              />
            )}
          </View>
        </View>

        {/* Bottom actions — Use photo / Retake */}
        <View
          style={[
            styles.previewActions,
            {
              paddingHorizontal: spacing.screenPadding,
              paddingVertical: spacing.lg,
              paddingBottom: Math.max(insets.bottom, spacing.lg),
              backgroundColor: colors.bg,
            },
          ]}
        >
          <Button
            variant="primary"
            label="Use photo"
            onPress={handleUsePhoto}
          />
          {/* Every AI call costs one of the shared daily checks; say so
              before spending it, as the other flows do. */}
          <Text
            style={[
              typography.caption,
              { color: colors.textMuted, textAlign: 'center', marginTop: spacing.xs },
            ]}
          >
            Uses 1 AI check
          </Text>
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
                { color: colors.primary, textAlign: 'center' },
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
          {!!aiResult?.candidate?.certainty && (
            <Chip
              label={`${aiResult.candidate.certainty.band.replace(/_/g, ' ')} certainty`}
              icon="info"
              variant={aiResult.identityAgrees === false ? 'warn' : 'ok'}
            />
          )}
        </View>

        {/* The call failed — say so plainly, and let them retry. */}
        {!!analysisError && (
          <Card style={{ marginTop: spacing.md }}>
            <View style={[styles.sectionHeader, { gap: spacing.sm }]}>
              <Icon name="alert" size={20} color={colors.statusError} />
              <Text style={[typography.body, { color: colors.statusError, flex: 1 }]}>
                {analysisError}
              </Text>
            </View>
            <View style={{ marginTop: spacing.md }}>
              <Button variant="secondary" label="Try again" onPress={handleRetake} />
            </View>
          </Card>
        )}

        {/* The headline finding: this is not the plant we thought.
            Wrong identity means wrong care from here on, and a photo of
            the real thing is the moment to catch it. */}
        {aiResult?.identityAgrees === false && !!aiResult.candidate && (
          <Card style={{ marginTop: spacing.md }}>
            <View style={[styles.sectionHeader, { gap: spacing.sm, marginBottom: spacing.ms }]}>
              <Icon name="alert" size={20} color={colors.statusWarn} />
              <Text style={[typography.h3, { color: colors.text, flex: 1 }]}>
                This looks like something else
              </Text>
            </View>
            <Text style={[typography.body, { color: colors.text, lineHeight: 22 }]}>
              We have it saved as {plant.name}, but this looks like{' '}
              {aiResult.candidate.identity.commonName} (
              {aiResult.candidate.identity.botanicalName}).
            </Text>
            <Text
              style={[
                typography.caption,
                { color: colors.textSecondary, marginTop: spacing.sm },
              ]}
            >
              Accepting refetches its care details. Anything you set yourself stays.
            </Text>
            <View style={{ marginTop: spacing.md }}>
              <Button
                variant="primary"
                label={
                  applyingIdentity
                    ? 'Updating…'
                    : `Yes, it's ${aiResult.candidate.identity.commonName}`
                }
                icon="check"
                onPress={handleAcceptIdentity}
                disabled={applyingIdentity}
              />
            </View>
          </Card>
        )}

        {/* Not an error: a 200 with an empty list and advice. */}
        {!!aiResult && aiResult.outcome !== 'identified' && !!aiResult.guidance && (
          <Card style={{ marginTop: spacing.md }}>
            <View style={[styles.sectionHeader, { gap: spacing.sm, marginBottom: spacing.ms }]}>
              <Icon name="info" size={20} color={colors.primary} />
              <Text style={[typography.h3, { color: colors.text, flex: 1 }]}>
                {aiResult.outcome === 'no_plant_detected'
                  ? "Couldn't see a plant"
                  : 'Not sure from this photo'}
              </Text>
            </View>
            <Text style={[typography.body, { color: colors.text, lineHeight: 22 }]}>
              {aiResult.guidance}
            </Text>
            <View style={{ marginTop: spacing.md }}>
              <Button variant="secondary" label="Take another photo" onPress={handleRetake} />
            </View>
          </Card>
        )}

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
            {environment.features.aiAnalysis
              ? 'Checked against your photo • Uses 1 AI check'
              : 'Local-only analysis • No AI or backend calls'}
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

  // Flash toggle — circular icon button (32×32)
  flashToggle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },

  // Camera card — card-based preview matching Capture tab
  cameraCard: {
    flex: 1,
    marginVertical: 8,
    minHeight: 120,
  },
  cameraCardInner: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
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

  // Bottom bar (camera state) — matches Capture tab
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
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 3,
    justifyContent: 'center',
    alignItems: 'center',
  },
  shutterInner: {
    width: 52,
    height: 52,
    borderRadius: 26,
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
