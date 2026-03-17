import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  Image,
  ScrollView,
  ActivityIndicator,
  InteractionManager,
  StyleSheet,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect } from '@react-navigation/native';
import { useTheme } from '../theme';
import { Screen, AppBar, Card, Button, Icon, Chip } from '../components';
import { usePlant, useData } from '../data';
import type { Plant } from '../models';
import type { RootStackScreenProps } from '../navigation/types';

type Props = RootStackScreenProps<'Analysis'>;

// ── Flow states ──────────────────────────────────────────────────

type FlowState = 'ready' | 'processing' | 'results';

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
  const { colors, typography, spacing, radii } = useTheme();
  const plantId = route.params?.plantId;
  const { plant, loading: plantLoading } = usePlant(plantId);
  const { editPlant } = useData();

  const [flowState, setFlowState] = useState<FlowState>('ready');
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Guard: prevent the camera from being launched more than once concurrently.
  const cameraLaunchedRef = useRef(false);

  const analysis = useMemo(
    () => (plant ? generateMockAnalysis(plant) : null),
    [plant],
  );

  // ── Camera launch ──

  const launchCamera = useCallback(async () => {
    // Prevent double invocation (React 18 Strict Mode, fast re-renders, etc.)
    if (cameraLaunchedRef.current) return;
    cameraLaunchedRef.current = true;

    try {
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== 'granted') {
        // Permission denied — stay on the ready screen so user can retry or go back
        cameraLaunchedRef.current = false;
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 0.8,
        allowsEditing: false,
      });

      if (result.canceled || !result.assets?.length) {
        // User dismissed the camera — stay on the ready screen
        cameraLaunchedRef.current = false;
        return;
      }

      setPhotoUri(result.assets[0].uri);
      setFlowState('processing');
    } catch (error) {
      console.warn('[AnalysisScreen] Camera error:', error);
      // Stay on the ready screen so the user can retry
      cameraLaunchedRef.current = false;
    }
  }, []);

  // Auto-launch camera once the screen is focused and the navigation
  // transition has finished. useFocusEffect ensures we wait for focus;
  // InteractionManager ensures animations are done.
  useFocusEffect(
    useCallback(() => {
      if (plantLoading || flowState !== 'ready') return;

      const task = InteractionManager.runAfterInteractions(() => {
        launchCamera();
      });

      return () => task.cancel();
    }, [plantLoading, flowState, launchCamera]),
  );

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

  const handleRetakePhoto = useCallback(() => {
    cameraLaunchedRef.current = false;
    launchCamera();
  }, [launchCamera]);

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
        <AppBar title="Analysis" onBack={handleBack} />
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
        <AppBar title="Analysis" onBack={handleBack} />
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

  // ── Ready state — waiting for / prompting camera ──

  if (flowState === 'ready') {
    return (
      <Screen>
        <AppBar title="Analyze Plant" onBack={handleBack} />
        <View style={styles.centered}>
          <Icon name="camera" size={48} color={colors.primary} />
          <Text
            style={[
              typography.h3,
              { color: colors.text, marginTop: spacing.md, textAlign: 'center' },
            ]}
          >
            Take a photo of {plant.name}
          </Text>
          <Text
            style={[
              typography.body,
              {
                color: colors.textSecondary,
                marginTop: spacing.sm,
                textAlign: 'center',
                lineHeight: 22,
              },
            ]}
          >
            We'll analyze the photo and suggest care updates.
          </Text>
          <View style={{ marginTop: spacing.xl, width: '100%', gap: spacing.sm }}>
            <Button
              variant="primary"
              label="Take Photo"
              icon="camera"
              onPress={handleRetakePhoto}
            />
            <Button
              variant="text"
              label="Go Back"
              onPress={handleBack}
            />
          </View>
        </View>
      </Screen>
    );
  }

  // ── Processing state ──

  if (flowState === 'processing') {
    return (
      <Screen>
        <AppBar title="Analyze Plant" onBack={handleBack} />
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
  processingImage: {
    width: 160,
    height: 160,
  },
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

