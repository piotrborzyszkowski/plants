import React, { useState, useMemo, useCallback } from 'react';
import { View, Text, FlatList, ActivityIndicator } from 'react-native';
import { useTheme } from '../theme';
import { Screen, Card, Chip, Tabs, Button, Icon } from '../components';
import { usePlants, useAreas } from '../data';
import { PlantHealth, derivePlantHealth } from '../models';
import type { Plant } from '../models';
import type { MainTabScreenProps } from '../navigation/types';

type Props = MainTabScreenProps<'MyPlants'>;

// ── Health chip mapping ──────────────────────────────────────────

const HEALTH_CONFIG: Record<
  PlantHealth,
  { label: string; variant: 'ok' | 'warn' | 'error'; icon: 'leaf' | 'alert' }
> = {
  [PlantHealth.HEALTHY]: { label: 'Healthy', variant: 'ok', icon: 'leaf' },
  [PlantHealth.ATTENTION]: { label: 'Attention', variant: 'warn', icon: 'alert' },
  [PlantHealth.CRITICAL]: { label: 'Critical', variant: 'error', icon: 'alert' },
};

// ── Main screen ──────────────────────────────────────────────────

export const MyPlantsScreen: React.FC<Props> = ({ navigation }) => {
  const { colors, typography, spacing } = useTheme();
  const { plants, loading } = usePlants();
  const { areas } = useAreas();
  const [activeTab, setActiveTab] = useState<'plants' | 'areas'>('plants');

  // Build a quick lookup for area names (O(1) per plant).
  const areaNameMap = useMemo(
    () => new Map(areas.map((a) => [a.id, a.name])),
    [areas],
  );

  /** Resolve the area label for a plant, with a readable fallback. */
  const areaLabel = useCallback(
    (plant: Plant): string => {
      if (!plant.areaId) return 'No area yet';
      return areaNameMap.get(plant.areaId) ?? 'Unknown area';
    },
    [areaNameMap],
  );

  // ── Handlers ──

  const handlePlantPress = useCallback(
    (plantId: string) => {
      navigation.navigate('PlantDetail', { plantId });
    },
    [navigation],
  );

  const handleViewAreas = useCallback(() => {
    setActiveTab('areas');
  }, []);

  const handleAddFirstPlant = useCallback(() => {
    navigation.navigate('AddPlant');
  }, [navigation]);

  // ── Render: Plant card ──

  const renderPlantCard = useCallback(
    ({ item }: { item: Plant }) => {
      const health = derivePlantHealth(item);
      const chipCfg = HEALTH_CONFIG[health];

      return (
        <Card
          onPress={() => handlePlantPress(item.id)}
          style={{ marginBottom: spacing.sm }}
        >
          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <View style={{ flex: 1, marginRight: spacing.sm }}>
              <Text
                style={[typography.h3, { color: colors.text }]}
                numberOfLines={1}
              >
                {item.name}
              </Text>
              <Text
                style={[
                  typography.bodySmall,
                  { color: colors.textSecondary, marginTop: spacing.xs },
                ]}
                numberOfLines={1}
              >
                {areaLabel(item)}
              </Text>
            </View>

            <Chip
              label={chipCfg.label}
              variant={chipCfg.variant}
              icon={chipCfg.icon}
            />
          </View>
        </Card>
      );
    },
    [colors, typography, spacing, areaLabel, handlePlantPress],
  );

  // ── Render: Empty state ──

  const renderEmptyState = () => (
    <View
      style={{
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        paddingTop: spacing.xxl,
      }}
    >
      <Icon name="plant" size={64} color={colors.textMuted} />
      <Text
        style={[
          typography.h2,
          { color: colors.text, marginTop: spacing.lg, textAlign: 'center' },
        ]}
      >
        No plants yet
      </Text>
      <Text
        style={[
          typography.body,
          {
            color: colors.textSecondary,
            marginTop: spacing.sm,
            textAlign: 'center',
            paddingHorizontal: spacing.xl,
          },
        ]}
      >
        Capture or add your first plant to get started.
      </Text>
      <View style={{ marginTop: spacing.lg }}>
        <Button
          variant="primary"
          label="Add first plant"
          icon="plus"
          onPress={handleAddFirstPlant}
        />
      </View>
    </View>
  );

  // ── Render: View Areas footer ──

  const renderListFooter = () => (
    <View style={{ marginTop: spacing.md, marginBottom: spacing.lg }}>
      <Button variant="secondary" label="View Areas →" onPress={handleViewAreas} />
    </View>
  );

  // ── Render: Areas tab placeholder ──
  // Full Areas tab content is implemented in a separate task (869cftd3y).

  const renderAreasTab = () => (
    <View
      style={{
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        paddingTop: spacing.xxl,
      }}
    >
      <Icon name="area" size={64} color={colors.textMuted} />
      <Text
        style={[
          typography.h2,
          { color: colors.text, marginTop: spacing.lg, textAlign: 'center' },
        ]}
      >
        Areas
      </Text>
      <Text
        style={[
          typography.body,
          {
            color: colors.textSecondary,
            marginTop: spacing.sm,
            textAlign: 'center',
            paddingHorizontal: spacing.xl,
          },
        ]}
      >
        {areas.length === 0
          ? 'No areas created yet.'
          : `${areas.length} area${areas.length !== 1 ? 's' : ''} created.`}
      </Text>
    </View>
  );

  // ── Render: Plants tab content ──

  const renderPlantsTab = () => {
    if (loading) {
      return (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', paddingTop: spacing.xxl }}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      );
    }

    if (plants.length === 0) {
      return renderEmptyState();
    }

    return (
      <FlatList
        data={plants}
        keyExtractor={(item) => item.id}
        renderItem={renderPlantCard}
        ListFooterComponent={renderListFooter}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: spacing.lg }}
      />
    );
  };

  // ── Main render ──

  return (
    <Screen scroll={activeTab === 'areas'}>
      <View style={{ paddingTop: spacing.xl }}>
        {/* Header */}
        <Text style={[typography.h1, { color: colors.text, marginBottom: spacing.sm }]}>
          My Plants
        </Text>
        <Text
          style={[
            typography.bodySmall,
            { color: colors.textSecondary, marginBottom: spacing.lg },
          ]}
        >
          {plants.length} plant{plants.length !== 1 ? 's' : ''}
        </Text>

        {/* Segmented control */}
        <Tabs
          tabs={[
            { key: 'plants', label: 'Plants' },
            { key: 'areas', label: 'Areas' },
          ]}
          activeKey={activeTab}
          onChange={(key) => setActiveTab(key as 'plants' | 'areas')}
        />

        <View style={{ height: spacing.lg }} />

        {/* Tab content */}
        {activeTab === 'plants' ? renderPlantsTab() : renderAreasTab()}
      </View>
    </Screen>
  );
};

