import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  Image,
  ScrollView,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { useTheme } from '../theme';
import { Screen, AppBar, Card, Chip, Button, Icon, AddPlantMethodSheet, AddPlantHereSheet, MovePlantModal } from '../components';
import type { AddPlantMethod } from '../components';
import { useArea, usePlantsByArea } from '../data';
import { PlantStatus, PlantHealth, derivePlantHealth } from '../models';
import type { Plant } from '../models';
import { useData } from '../data';
import type { RootStackScreenProps } from '../navigation/types';

type Props = RootStackScreenProps<'AreaDetail'>;

// ── Health chip mapping ──────────────────────────────────────────

const HEALTH_CONFIG: Record<
  PlantHealth,
  { label: string; variant: 'ok' | 'warn' | 'error'; icon: 'leaf' | 'alert' }
> = {
  [PlantHealth.HEALTHY]: { label: 'Healthy', variant: 'ok', icon: 'leaf' },
  [PlantHealth.ATTENTION]: { label: 'Attention', variant: 'warn', icon: 'alert' },
  [PlantHealth.CRITICAL]: { label: 'Critical', variant: 'error', icon: 'alert' },
};

const STATUS_LABEL: Record<PlantStatus, string> = {
  [PlantStatus.EXISTING]: 'Existing',
  [PlantStatus.PLANNED]: 'Planned',
};

// ── Main screen ──────────────────────────────────────────────────

export const AreaDetailScreen: React.FC<Props> = ({ navigation, route }) => {
  const { colors, typography, spacing, radii } = useTheme();
  const areaId = route.params?.areaId;
  const { area, loading: areaLoading } = useArea(areaId);
  const { plants, loading: plantsLoading } = usePlantsByArea(areaId ?? '');
  const { editPlant } = useData();

  const loading = areaLoading || plantsLoading;

  // ── Sheet / modal state ──
  const [showAddHereSheet, setShowAddHereSheet] = useState(false);
  const [showMethodSheet, setShowMethodSheet] = useState(false);
  const [movePlant, setMovePlant] = useState<Plant | null>(null);

  // ── Handlers ──

  const handleBack = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handlePlantPress = useCallback(
    (plantId: string) => {
      navigation.navigate('PlantDetail', { plantId });
    },
    [navigation],
  );

  const handleAddPlant = useCallback(() => {
    setShowAddHereSheet(true);
  }, []);

  /** "New plant" chosen in AddPlantHereSheet → open the method chooser. */
  const handleAddHereNew = useCallback(() => {
    setShowMethodSheet(true);
  }, []);

  /** An existing (area-less) plant was selected to move here. */
  const handleAddHereExisting = useCallback(
    async (plant: Plant) => {
      if (plant.quantityMode === 'multiple') {
        // Multi-plant: show move dialog.
        setMovePlant(plant);
      } else {
        // Single plant: move directly.
        await editPlant(plant.id, { areaId: areaId ?? null });
      }
    },
    [editPlant, areaId],
  );

  const handleMethodSelect = useCallback(
    (method: AddPlantMethod) => {
      const passAreaId = areaId ?? undefined;
      switch (method) {
        case 'camera':
          navigation.navigate('MainTabs', { screen: 'Home', params: { areaId: passAreaId } });
          break;
        case 'voice':
          navigation.navigate('VoiceCapture', { areaId: passAreaId });
          break;
        case 'manual':
          navigation.navigate('AddPlant', { areaId: passAreaId });
          break;
      }
    },
    [navigation, areaId],
  );

  const handleSuggestPlant = useCallback(() => {
    navigation.navigate('SuggestPlant', {
      areaId: areaId ?? undefined,
      areaName: area?.name,
    });
  }, [navigation, areaId, area?.name]);

  // ── Loading state ──

  if (loading) {
    return (
      <Screen>
        <AppBar title="Area" onBack={handleBack} />
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </Screen>
    );
  }

  // ── Not found state ──

  if (!area) {
    return (
      <Screen>
        <AppBar title="Area" onBack={handleBack} />
        <View style={styles.centered}>
          <Icon name="alert" size={48} color={colors.textMuted} />
          <Text
            style={[
              typography.h3,
              { color: colors.text, marginTop: spacing.md, textAlign: 'center' },
            ]}
          >
            Area not found
          </Text>
          <Text
            style={[
              typography.body,
              { color: colors.textSecondary, marginTop: spacing.sm, textAlign: 'center' },
            ]}
          >
            This area may have been removed.
          </Text>
        </View>
      </Screen>
    );
  }

  // ── Sections ──

  const renderHero = () => (
    <View
      style={[
        styles.heroContainer,
        {
          backgroundColor: colors.surfaceVariant,
          borderRadius: radii.xl,
          overflow: 'hidden',
        },
      ]}
    >
      {area.photoUri ? (
        <Image
          source={{ uri: area.photoUri }}
          style={styles.heroImage}
          resizeMode="cover"
        />
      ) : (
        <View style={styles.heroPlaceholder}>
          <Icon name="area" size={64} color={colors.textMuted} />
        </View>
      )}
    </View>
  );

  const renderConditions = () => {
    if (!area.description.trim()) return null;

    return (
      <Card style={{ marginTop: spacing.md }}>
        <View style={[styles.sectionTitleRow, { gap: spacing.sm, marginBottom: spacing.ms }]}>
          <Icon name="info" size={18} color={colors.primary} />
          <Text style={[typography.h3, { color: colors.text }]}>
            Conditions
          </Text>
        </View>
        <Text style={[typography.body, { color: colors.text, lineHeight: 22 }]}>
          {area.description}
        </Text>
      </Card>
    );
  };

  const renderPlantCard = (plant: Plant) => {
    const health = derivePlantHealth(plant);
    const healthCfg = HEALTH_CONFIG[health];
    const photoUri = plant.photoUris?.length ? plant.photoUris[0] : null;

    return (
      <Card
        key={plant.id}
        onPress={() => handlePlantPress(plant.id)}
        style={{ marginBottom: spacing.sm }}
      >
        <View style={styles.plantCardRow}>
          {/* Thumbnail */}
          <View
            style={[
              styles.thumbnail,
              {
                backgroundColor: colors.surfaceVariant,
                borderRadius: radii.md,
                marginRight: spacing.ms,
              },
            ]}
          >
            {photoUri ? (
              <Image
                source={{ uri: photoUri }}
                style={styles.thumbnailImage}
                resizeMode="cover"
              />
            ) : (
              <Icon name="plant" size={24} color={colors.textMuted} />
            )}
          </View>

          {/* Name + species */}
          <View style={styles.plantCardInfo}>
            <Text
              style={[typography.h3, { color: colors.text }]}
              numberOfLines={1}
            >
              {plant.name}
            </Text>
            {plant.species.trim() ? (
              <Text
                style={[
                  typography.bodySmall,
                  { color: colors.textSecondary, marginTop: spacing.xs },
                ]}
                numberOfLines={1}
              >
                {plant.species}
              </Text>
            ) : null}
            {plant.quantityMode === 'multiple' && (
              <Text
                style={[
                  typography.caption,
                  { color: colors.primary, marginTop: spacing.xs },
                ]}
              >
                {plant.quantity != null ? `${plant.quantity} plants` : 'Multiple plants'}
              </Text>
            )}
          </View>

          {/* Status / health chip */}
          <View style={styles.plantCardChips}>
            {plant.status === PlantStatus.PLANNED ? (
              <Chip label={STATUS_LABEL[plant.status]} variant="planned" icon="plant" />
            ) : (
              <Chip
                label={healthCfg.label}
                variant={healthCfg.variant}
                icon={healthCfg.icon}
              />
            )}
          </View>
        </View>
      </Card>
    );
  };

  const renderEmptyState = () => (
    <View style={[styles.emptyState, { paddingVertical: spacing.xxl }]}>
      <Icon name="plant" size={48} color={colors.textMuted} />
      <Text
        style={[
          typography.h3,
          { color: colors.text, marginTop: spacing.md, textAlign: 'center' },
        ]}
      >
        No plants in this area yet
      </Text>
      <Text
        style={[
          typography.body,
          {
            color: colors.textSecondary,
            marginTop: spacing.sm,
            textAlign: 'center',
            paddingHorizontal: spacing.lg,
          },
        ]}
      >
        Add your first plant or describe what you want.
      </Text>
      <View style={{ marginTop: spacing.lg, gap: spacing.sm, alignItems: 'center' }}>
        <Button
          variant="primary"
          label="Suggest a plant"
          icon="search"
          onPress={handleSuggestPlant}
        />
        <Button
          variant="secondary"
          label="Add plant here"
          icon="plus"
          onPress={handleAddPlant}
        />
      </View>
    </View>
  );

  const renderPlantList = () => (
    <View style={{ marginTop: spacing.lg }}>
      {/* Section header */}
      <View
        style={[
          styles.sectionHeader,
          { marginBottom: spacing.ms },
        ]}
      >
        <Text style={[typography.h2, { color: colors.text }]}>
          Plants in this area
        </Text>
        <Text style={[typography.body, { color: colors.textSecondary }]}>
          {plants.length}
        </Text>
      </View>

      {/* Plant cards or empty state */}
      {plants.length > 0 ? (
        <>
          {plants.map(renderPlantCard)}

          {/* CTAs after the list */}
          <View style={{ marginTop: spacing.md, gap: spacing.sm }}>
            <Button
              variant="primary"
              label="Suggest a plant"
              icon="search"
              onPress={handleSuggestPlant}
            />
            <Button
              variant="secondary"
              label="Add plant to this area"
              icon="plus"
              onPress={handleAddPlant}
            />
          </View>
        </>
      ) : (
        renderEmptyState()
      )}
    </View>
  );

  // ── Render ──

  return (
    <Screen>
      <AppBar title={area.name} onBack={handleBack} />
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
        {renderHero()}
        {renderConditions()}
        {renderPlantList()}
      </ScrollView>

      {/* Step 1: New vs Existing chooser */}
      <AddPlantHereSheet
        visible={showAddHereSheet}
        onClose={() => setShowAddHereSheet(false)}
        onNew={handleAddHereNew}
        onExistingSelect={handleAddHereExisting}
      />

      {/* Step 2 (New path): method chooser */}
      <AddPlantMethodSheet
        visible={showMethodSheet}
        onClose={() => setShowMethodSheet(false)}
        onSelect={handleMethodSelect}
      />

      {/* Step 2 (Existing path): multi-plant move dialog */}
      {movePlant && areaId && (
        <MovePlantModal
          visible={!!movePlant}
          plant={movePlant}
          targetAreaId={areaId}
          onClose={() => setMovePlant(null)}
          onComplete={() => setMovePlant(null)}
        />
      )}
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

  // Hero
  heroContainer: {
    width: '100%',
    height: 180,
  },
  heroImage: {
    width: '100%',
    height: '100%',
  },
  heroPlaceholder: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },

  // Section titles
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },

  // Plant card
  plantCardRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  thumbnail: {
    width: 48,
    height: 48,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  thumbnailImage: {
    width: '100%',
    height: '100%',
  },
  plantCardInfo: {
    flex: 1,
  },
  plantCardChips: {
    marginLeft: 8,
  },

  // Empty state
  emptyState: {
    alignItems: 'center',
  },
});
