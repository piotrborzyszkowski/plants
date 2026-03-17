import React, { useMemo, useCallback } from 'react';
import {
  View,
  Text,
  Image,
  ScrollView,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { useTheme } from '../theme';
import { Screen, AppBar, Card, Chip, Button, Icon } from '../components';
import { usePlant, useArea } from '../data';
import { PlantStatus, PlantHealth, derivePlantHealth } from '../models';
import type { RootStackScreenProps } from '../navigation/types';

type Props = RootStackScreenProps<'PlantDetail'>;

// ── Health chip mapping ──────────────────────────────────────────

const HEALTH_CONFIG: Record<
  PlantHealth,
  { label: string; variant: 'ok' | 'warn' | 'error'; icon: 'leaf' | 'alert' }
> = {
  [PlantHealth.HEALTHY]: { label: 'Looks fine', variant: 'ok', icon: 'leaf' },
  [PlantHealth.ATTENTION]: { label: 'Check soon', variant: 'warn', icon: 'alert' },
  [PlantHealth.CRITICAL]: { label: 'Needs help', variant: 'error', icon: 'alert' },
};

const STATUS_LABEL: Record<PlantStatus, string> = {
  [PlantStatus.EXISTING]: 'Existing',
  [PlantStatus.PLANNED]: 'Planned',
};

// ── Main screen ──────────────────────────────────────────────────

export const PlantDetailScreen: React.FC<Props> = ({ navigation, route }) => {
  const { colors, typography, spacing, radii, shadows } = useTheme();
  const plantId = route.params?.plantId;
  const { plant, loading } = usePlant(plantId);
  const { area } = useArea(plant?.areaId ?? undefined);

  // ── Derived values ──

  const health = useMemo(
    () => (plant ? derivePlantHealth(plant) : null),
    [plant],
  );

  const healthCfg = health ? HEALTH_CONFIG[health] : null;

  const photoUri = useMemo(
    () => (plant?.photoUris?.length ? plant.photoUris[0] : null),
    [plant],
  );

  const lastCheckLabel = useMemo(() => {
    if (!plant?.updatedAt) return null;
    try {
      const d = new Date(plant.updatedAt);
      return d.toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return null;
    }
  }, [plant?.updatedAt]);

  // ── Handlers ──

  const handleBack = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handleAreaPress = useCallback(() => {
    if (plant?.areaId) {
      navigation.navigate('AreaDetail', { areaId: plant.areaId });
    }
  }, [navigation, plant?.areaId]);

  const handleAnalyze = useCallback(() => {
    if (plant) {
      navigation.navigate('Analysis', { plantId: plant.id });
    }
  }, [navigation, plant]);

  const handleEdit = useCallback(() => {
    // Edit flow — for Alpha1 navigate to AddPlant as an edit placeholder
    // A dedicated Edit screen can be added in a future task
    if (plant) {
      navigation.navigate('AddPlant', { status: plant.status });
    }
  }, [navigation, plant]);

  // ── Loading state ──

  if (loading) {
    return (
      <Screen>
        <AppBar title="Plant Detail" onBack={handleBack} />
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </Screen>
    );
  }

  // ── Not found state ──

  if (!plant) {
    return (
      <Screen>
        <AppBar title="Plant Detail" onBack={handleBack} />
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
          <Text
            style={[
              typography.body,
              { color: colors.textSecondary, marginTop: spacing.sm, textAlign: 'center' },
            ]}
          >
            This plant may have been removed.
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
      {photoUri ? (
        <Image
          source={{ uri: photoUri }}
          style={styles.heroImage}
          resizeMode="cover"
        />
      ) : (
        <View style={styles.heroPlaceholder}>
          <Icon name="plant" size={64} color={colors.textMuted} />
        </View>
      )}
    </View>
  );

  const renderChips = () => (
    <View style={[styles.chipRow, { gap: spacing.sm, marginTop: spacing.md }]}>
      <Chip
        label={STATUS_LABEL[plant.status]}
        icon="plant"
        variant={plant.status === PlantStatus.EXISTING ? 'existing' : 'planned'}
        selected
      />
      {plant.areaId && (
        <Chip
          label={area?.name ?? 'Unknown area'}
          icon="area"
          variant="primary"
          onPress={handleAreaPress}
        />
      )}
    </View>
  );

  const renderStatusSummary = () => {
    if (!healthCfg) return null;

    return (
      <Card style={{ marginTop: spacing.md }}>
        <View style={[styles.statusRow, { gap: spacing.sm }]}>
          <Chip
            label={healthCfg.label}
            variant={healthCfg.variant}
            icon={healthCfg.icon}
          />
          {lastCheckLabel && (
            <Text style={[typography.caption, { color: colors.textSecondary }]}>
              Last updated {lastCheckLabel}
            </Text>
          )}
        </View>
      </Card>
    );
  };

  const renderCareRow = (label: string, value: string, iconName: 'water' | 'sun' | 'leaf') => {
    if (!value.trim()) return null;

    return (
      <View style={[styles.careRow, { paddingVertical: spacing.sm }]}>
        <View style={[styles.careLabel, { gap: spacing.sm }]}>
          <Icon name={iconName} size={18} color={colors.primary} />
          <Text style={[typography.bodySmall, { color: colors.textSecondary, fontWeight: '500' }]}>
            {label}
          </Text>
        </View>
        <Text
          style={[
            typography.body,
            { color: colors.text, marginTop: spacing.xs },
          ]}
        >
          {value}
        </Text>
      </View>
    );
  };

  const renderCareEnvironment = () => {
    const hasAnyCare =
      plant.watering.trim() || plant.light.trim() || plant.otherCare.trim();

    if (!hasAnyCare) return null;

    return (
      <Card style={{ marginTop: spacing.md }}>
        <Text
          style={[
            typography.h3,
            { color: colors.text, marginBottom: spacing.ms },
          ]}
        >
          Care & Environment
        </Text>

        {renderCareRow('Watering', plant.watering, 'water')}
        {renderCareRow('Light', plant.light, 'sun')}
        {renderCareRow('Other Care', plant.otherCare, 'leaf')}
      </Card>
    );
  };

  const renderNotes = () => {
    if (!plant.notes.trim()) return null;

    return (
      <Card style={{ marginTop: spacing.md }}>
        <Text
          style={[
            typography.h3,
            { color: colors.text, marginBottom: spacing.ms },
          ]}
        >
          Notes & Conditions
        </Text>
        <Text style={[typography.body, { color: colors.text, lineHeight: 22 }]}>
          {plant.notes}
        </Text>
      </Card>
    );
  };

  const renderActions = () => (
    <View style={[styles.actionsContainer, { gap: spacing.sm, marginTop: spacing.lg }]}>
      <Button
        variant="primary"
        label="Analyze with Camera"
        icon="camera"
        onPress={handleAnalyze}
      />
      <Button
        variant="secondary"
        label="Edit Plant"
        onPress={handleEdit}
      />
    </View>
  );

  // ── Render ──

  return (
    <Screen>
      <AppBar title={plant.name} onBack={handleBack} />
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

        {plant.species ? (
          <Text
            style={[
              typography.bodySmall,
              { color: colors.textSecondary, marginTop: spacing.sm },
            ]}
          >
            {plant.species}
          </Text>
        ) : null}

        {renderChips()}

        {renderStatusSummary()}

        {renderCareEnvironment()}

        {renderNotes()}

        {renderActions()}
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

  // Hero
  heroContainer: {
    width: '100%',
    height: 220,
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

  // Chips
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
  },

  // Status summary
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
  },

  // Care rows
  careRow: {
    // padding applied inline
  },
  careLabel: {
    flexDirection: 'row',
    alignItems: 'center',
  },

  // Actions
  actionsContainer: {
    // gap applied inline
  },
});

