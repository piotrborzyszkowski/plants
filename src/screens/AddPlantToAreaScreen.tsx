/**
 * AddPlantToAreaScreen
 *
 * Full-screen view opened from Area Details → "Add plant here".
 * Presents two flows:
 *
 *  Flow A – "Add new plant here"
 *    Opens AddPlantMethodSheet → Camera / Voice / Manual (area pre-set + locked).
 *
 *  Flow B – "Move existing plant here"
 *    Reveals a Move-from block with a source dropdown (Plants without area +
 *    all other areas). After selecting a source the user picks one plant via a
 *    radio-button list. Confirming uses the quantity / multi-instance rules
 *    from MovePlantModal.
 */

import React, { useState, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  Image,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { useTheme } from '../theme';
import {
  Screen,
  AppBar,
  Button,
  Icon,
  AddPlantMethodSheet,
  MovePlantModal,
} from '../components';
import type { AddPlantMethod } from '../components';
import { useArea, useAreas, usePlants, useData } from '../data';
import type { Plant } from '../models';
import type { RootStackScreenProps } from '../navigation/types';

type Props = RootStackScreenProps<'AddPlantToArea'>;

// ── Types ──────────────────────────────────────────────────────────

interface SourceOption {
  id: string; // 'no-area' | areaId
  name: string;
}

// ── Component ──────────────────────────────────────────────────────

export const AddPlantToAreaScreen: React.FC<Props> = ({ navigation, route }) => {
  const { colors, typography, spacing, radii } = useTheme();
  const { areaId } = route.params;

  const { area, loading: areaLoading } = useArea(areaId);
  const { areas } = useAreas();
  const { plants } = usePlants();
  const { editPlant } = useData();

  // ── UI state ──

  const [showMoveSection, setShowMoveSection] = useState(false);
  const [showSourcePicker, setShowSourcePicker] = useState(false);
  const [sourceId, setSourceId] = useState<string | null>(null);
  const [selectedPlantId, setSelectedPlantId] = useState<string | null>(null);
  const [movePlant, setMovePlant] = useState<Plant | null>(null);
  const [showMethodSheet, setShowMethodSheet] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // ── Derived data ──

  /** All source options: "Plants without area" first, then all other areas. */
  const sourceOptions = useMemo<SourceOption[]>(() => {
    const opts: SourceOption[] = [{ id: 'no-area', name: 'Plants without area' }];
    areas
      .filter((a) => a.id !== areaId)
      .forEach((a) => opts.push({ id: a.id, name: a.name }));
    return opts;
  }, [areas, areaId]);

  /** True when at least one useful source exists. */
  const hasAnySources = useMemo(
    () =>
      plants.some((p) => p.areaId === null) ||
      areas.some((a) => a.id !== areaId),
    [plants, areas, areaId],
  );

  /** Label of the currently selected source, or null. */
  const sourceName = useMemo(() => {
    if (!sourceId) return null;
    return sourceOptions.find((o) => o.id === sourceId)?.name ?? null;
  }, [sourceId, sourceOptions]);

  /** Plants belonging to the currently selected source. */
  const sourcePlants = useMemo<Plant[]>(() => {
    if (!sourceId) return [];
    const matches =
      sourceId === 'no-area'
        ? plants.filter((p) => p.areaId === null)
        : plants.filter((p) => p.areaId === sourceId);
    return [...matches].sort((a, b) => a.name.localeCompare(b.name));
  }, [plants, sourceId]);

  // ── Helpers ──

  const showToastThenGoBack = useCallback(
    (message: string) => {
      setToast(message);
      setTimeout(() => navigation.goBack(), 1300);
    },
    [navigation],
  );

  // ── Handlers ──

  const handleBack = useCallback(() => navigation.goBack(), [navigation]);

  const handleAddNew = useCallback(() => setShowMethodSheet(true), []);

  const handleMoveExisting = useCallback(() => {
    setShowMoveSection(true);
  }, []);

  const handleMethodSelect = useCallback(
    (method: AddPlantMethod) => {
      setShowMethodSheet(false);
      switch (method) {
        case 'camera':
          navigation.navigate('MainTabs', {
            screen: 'Home',
            params: { areaId },
          });
          break;
        case 'voice':
          navigation.navigate('VoiceCapture', { areaId });
          break;
        case 'manual':
          navigation.navigate('AddPlant', { areaId, areaLocked: true });
          break;
      }
    },
    [navigation, areaId],
  );

  const handleSelectSource = useCallback(
    (id: string) => {
      if (id !== sourceId) {
        setSelectedPlantId(null); // clear plant selection on source change
      }
      setSourceId(id);
      setShowSourcePicker(false);
    },
    [sourceId],
  );

  const handleSelectPlant = useCallback(
    (plantId: string) => {
      setSelectedPlantId((prev) => (prev === plantId ? null : plantId));
    },
    [],
  );

  const handleConfirmMove = useCallback(async () => {
    if (!selectedPlantId) return;
    const plant = sourcePlants.find((p) => p.id === selectedPlantId);
    if (!plant) return;

    if (plant.quantityMode === 'multiple') {
      setMovePlant(plant);
    } else {
      setBusy(true);
      try {
        await editPlant(plant.id, { areaId });
        showToastThenGoBack(`Plant moved to ${area?.name ?? 'area'}.`);
      } catch {
        setToast("This plant can't be moved right now. Try again.");
        setTimeout(() => setToast(null), 2500);
      } finally {
        setBusy(false);
      }
    }
  }, [selectedPlantId, sourcePlants, areaId, area, editPlant, showToastThenGoBack]);

  const handleMovePlantComplete = useCallback(() => {
    setMovePlant(null);
    showToastThenGoBack(`Plant moved to ${area?.name ?? 'area'}.`);
  }, [area, showToastThenGoBack]);

  // ── Loading ──

  if (areaLoading) {
    return (
      <Screen>
        <AppBar title="Add plant to area" onBack={handleBack} />
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </Screen>
    );
  }

  if (!area) {
    return (
      <Screen>
        <AppBar title="Add plant to area" onBack={handleBack} />
        <View style={styles.centered}>
          <Icon name="alert" size={40} color={colors.textMuted} />
          <Text style={[typography.h3, { color: colors.text, marginTop: spacing.md }]}>
            Area not found
          </Text>
        </View>
      </Screen>
    );
  }

  // ── Render helpers ──

  const renderPlantRow = (plant: Plant) => {
    const isSelected = plant.id === selectedPlantId;
    const photoUri = plant.photoUris?.length ? plant.photoUris[0] : null;

    return (
      <TouchableOpacity
        key={plant.id}
        style={[
          styles.plantRow,
          {
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.ms,
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderBottomColor: colors.border,
            backgroundColor: isSelected ? colors.primarySoft : 'transparent',
          },
        ]}
        onPress={() => handleSelectPlant(plant.id)}
        activeOpacity={0.7}
        accessibilityRole="radio"
        accessibilityState={{ checked: isSelected }}
        accessibilityLabel={plant.name}
      >
        {/* Circular thumbnail */}
        <View
          style={[
            styles.thumbnail,
            {
              backgroundColor: colors.surfaceVariant,
              borderRadius: radii.full,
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
            <Icon name="plant" size={20} color={colors.textMuted} />
          )}
        </View>

        {/* Plant info */}
        <View style={styles.plantInfo}>
          <Text
            style={[typography.body, { color: colors.text, fontWeight: '500' }]}
            numberOfLines={1}
          >
            {plant.name}
          </Text>
          {plant.species.trim() ? (
            <Text
              style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}
              numberOfLines={1}
            >
              {plant.species}
            </Text>
          ) : null}
          {plant.quantityMode === 'multiple' && (
            <Text style={[typography.caption, { color: colors.primary, marginTop: 2 }]}>
              {plant.quantity != null
                ? `Quantity: ${plant.quantity}`
                : 'Quantity: Multiple'}
            </Text>
          )}
        </View>

        {/* Radio button */}
        <View
          style={[
            styles.radio,
            {
              borderColor: isSelected ? colors.primary : colors.border,
              backgroundColor: isSelected ? colors.primary : 'transparent',
            },
          ]}
        >
          {isSelected && (
            <View style={[styles.radioDot, { backgroundColor: colors.textOnPrimary }]} />
          )}
        </View>
      </TouchableOpacity>
    );
  };

  const renderMoveSection = () => (
    <View style={{ marginTop: spacing.xl }}>
      {/* Section label */}
      <Text
        style={[
          typography.bodySmall,
          {
            color: colors.text,
            fontWeight: '600',
            marginBottom: spacing.sm,
            textTransform: 'uppercase',
            letterSpacing: 0.5,
          },
        ]}
      >
        Move from
      </Text>

      {/* Source picker field */}
      <TouchableOpacity
        style={[
          styles.sourcePickerField,
          {
            backgroundColor: hasAnySources ? colors.surface : colors.surfaceVariant,
            borderColor: showSourcePicker ? colors.primary : colors.border,
            borderRadius: radii.lg,
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.ms,
            opacity: hasAnySources ? 1 : 0.6,
          },
        ]}
        onPress={hasAnySources ? () => setShowSourcePicker((v) => !v) : undefined}
        activeOpacity={0.7}
        disabled={!hasAnySources}
        accessibilityRole="combobox"
        accessibilityLabel="Select source"
      >
        <Text
          style={[
            typography.body,
            {
              flex: 1,
              color: sourceName ? colors.text : colors.textMuted,
            },
          ]}
          numberOfLines={1}
        >
          {sourceName ?? 'Select where to move from'}
        </Text>
        <Icon
          name={showSourcePicker ? 'back' : 'chevronRight'}
          size={18}
          color={colors.textMuted}
        />
      </TouchableOpacity>

      {/* No-sources helper text */}
      {!hasAnySources && (
        <Text
          style={[
            typography.bodySmall,
            { color: colors.textMuted, marginTop: spacing.sm },
          ]}
        >
          There are no other areas or unassigned plants to move from yet.
        </Text>
      )}

      {/* Inline source dropdown */}
      {showSourcePicker && hasAnySources && (
        <View
          style={[
            styles.sourceDropdown,
            {
              backgroundColor: colors.surface,
              borderColor: colors.primary,
              borderRadius: radii.lg,
              marginTop: 2,
              overflow: 'hidden',
            },
          ]}
        >
          {sourceOptions.map((opt, idx) => (
            <TouchableOpacity
              key={opt.id}
              style={[
                styles.sourceOption,
                {
                  paddingHorizontal: spacing.md,
                  paddingVertical: spacing.ms,
                  backgroundColor:
                    opt.id === sourceId ? colors.primarySoft : 'transparent',
                  borderBottomWidth:
                    idx < sourceOptions.length - 1 ? StyleSheet.hairlineWidth : 0,
                  borderBottomColor: colors.border,
                },
              ]}
              onPress={() => handleSelectSource(opt.id)}
              activeOpacity={0.7}
            >
              <Text
                style={[
                  typography.body,
                  {
                    color:
                      opt.id === sourceId ? colors.primary : colors.text,
                    fontWeight: opt.id === sourceId ? '600' : '400',
                  },
                ]}
                numberOfLines={1}
              >
                {opt.name}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {/* Plant list (only when source selected and picker closed) */}
      {sourceId && !showSourcePicker && (
        <View style={{ marginTop: spacing.lg }}>
          {/* List header */}
          <View
            style={[
              styles.listHeader,
              { marginBottom: spacing.sm },
            ]}
          >
            <Text style={[typography.h3, { color: colors.text }]}>
              Plants in {sourceName}
            </Text>
            <Text style={[typography.bodySmall, { color: colors.textSecondary }]}>
              {sourcePlants.length}{' '}
              {sourcePlants.length === 1 ? 'plant' : 'plants'}
            </Text>
          </View>

          {sourcePlants.length === 0 ? (
            /* Empty state */
            <View style={[styles.emptySource, { paddingVertical: spacing.xl }]}>
              <Icon name="plant" size={36} color={colors.textMuted} />
              <Text
                style={[
                  typography.h3,
                  { color: colors.text, marginTop: spacing.sm, textAlign: 'center' },
                ]}
              >
                No plants here yet
              </Text>
              <Text
                style={[
                  typography.bodySmall,
                  {
                    color: colors.textSecondary,
                    marginTop: spacing.xs,
                    textAlign: 'center',
                  },
                ]}
              >
                Pick a different source or add a new plant instead.
              </Text>
            </View>
          ) : (
            /* Plant list */
            <View
              style={[
                styles.plantList,
                {
                  backgroundColor: colors.surface,
                  borderRadius: radii.lg,
                  borderWidth: 1,
                  borderColor: colors.border,
                  overflow: 'hidden',
                },
              ]}
            >
              {sourcePlants.map(renderPlantRow)}
            </View>
          )}
        </View>
      )}
    </View>
  );

  // ── Main render ──

  const showStickyFooter = showMoveSection && !!sourceId && !showSourcePicker;

  return (
    <Screen>
      <AppBar title={`Add plant to ${area.name}`} onBack={handleBack} />

      <View style={styles.flex}>
        <ScrollView
          style={styles.flex}
          contentContainerStyle={[
            styles.scrollContent,
            {
              padding: spacing.screenPadding,
              paddingBottom: showStickyFooter ? spacing.xxl + 72 : spacing.xxl,
            },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Helper text */}
          <Text
            style={[
              typography.body,
              { color: colors.textSecondary, marginBottom: spacing.lg },
            ]}
          >
            Choose how you want to add a plant to this area.
          </Text>

          {/* CTA 1: Add new plant (primary, full-width) */}
          <View style={{ marginBottom: spacing.sm + 4 }}>
            <Button
              variant="primary"
              label="Add new plant here"
              icon="plus"
              onPress={handleAddNew}
            />
          </View>

          {/* CTA 2: Move existing plant (secondary/outlined, full-width) */}
          <Button
            variant="secondary"
            label="Move existing plant here"
            icon="plant"
            onPress={handleMoveExisting}
          />

          {/* Move-from section (revealed on tap of CTA 2) */}
          {showMoveSection && renderMoveSection()}
        </ScrollView>

        {/* Sticky footer — visible once a source is selected */}
        {showStickyFooter && (
          <View
            style={[
              styles.stickyFooter,
              {
                backgroundColor: colors.surface,
                borderTopColor: colors.border,
                paddingHorizontal: spacing.screenPadding,
                paddingTop: spacing.ms,
                paddingBottom: spacing.lg,
              },
            ]}
          >
            <Button
              variant="primary"
              label={`Move plant to ${area.name}`}
              onPress={handleConfirmMove}
              disabled={!selectedPlantId || busy}
            />
          </View>
        )}
      </View>

      {/* Toast / snackbar */}
      {toast && (
        <View
          style={[
            styles.toast,
            {
              backgroundColor: colors.primary,
              marginHorizontal: spacing.screenPadding,
              borderRadius: radii.lg,
              paddingHorizontal: spacing.md,
              paddingVertical: spacing.sm,
              bottom: spacing.xxl,
            },
          ]}
        >
          <Text style={[typography.bodySmall, { color: colors.textOnPrimary }]}>
            {toast}
          </Text>
        </View>
      )}

      {/* Add-plant method sheet (Flow A) */}
      <AddPlantMethodSheet
        visible={showMethodSheet}
        onClose={() => setShowMethodSheet(false)}
        onSelect={handleMethodSelect}
      />

      {/* Multi-plant move modal (Flow B — multiple-quantity path) */}
      {movePlant && (
        <MovePlantModal
          visible={!!movePlant}
          plant={movePlant}
          targetAreaId={areaId}
          onClose={() => setMovePlant(null)}
          onComplete={handleMovePlantComplete}
        />
      )}
    </Screen>
  );
};

// ── Styles ─────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scrollContent: { flexGrow: 1 },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },

  // Source picker
  sourcePickerField: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
  },
  sourceDropdown: {
    borderWidth: 1,
  },
  sourceOption: {},

  // Plant list
  listHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  plantList: {},
  plantRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  thumbnail: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  thumbnailImage: {
    width: '100%',
    height: '100%',
  },
  plantInfo: {
    flex: 1,
  },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 8,
    flexShrink: 0,
  },
  radioDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },

  // Empty source state
  emptySource: {
    alignItems: 'center',
  },

  // Sticky footer
  stickyFooter: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },

  // Toast
  toast: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
});
