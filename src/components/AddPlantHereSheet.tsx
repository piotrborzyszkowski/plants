/**
 * AddPlantHereSheet
 *
 * Bottom sheet shown when the user taps "Add plant here" on the Area Detail
 * screen. Presents two primary options:
 *
 *   • New plant  — delegates to the caller to open the method chooser.
 *   • Existing   — expands an inline list of plants that currently have no
 *                  area assigned; the caller handles the actual move logic.
 */

import React, { useState } from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { useTheme } from '../theme';
import { Icon } from './Icon';
import { usePlantsWithNoArea } from '../data';
import type { Plant } from '../models';

interface AddPlantHereSheetProps {
  visible: boolean;
  onClose: () => void;
  /** Called when the user chooses to add a brand-new plant. */
  onNew: () => void;
  /**
   * Called when the user selects an existing (area-less) plant to move here.
   * The caller is responsible for showing any multi-plant move dialog.
   */
  onExistingSelect: (plant: Plant) => void;
}

export const AddPlantHereSheet: React.FC<AddPlantHereSheetProps> = ({
  visible,
  onClose,
  onNew,
  onExistingSelect,
}) => {
  const { colors, typography, spacing, radii, shadows } = useTheme();
  const { plants: noAreaPlants, loading } = usePlantsWithNoArea();
  const [showExisting, setShowExisting] = useState(false);

  const handleNew = () => {
    onClose();
    onNew();
  };

  const handleExistingToggle = () => {
    setShowExisting((prev) => !prev);
  };

  const handleSelectPlant = (plant: Plant) => {
    onClose();
    setShowExisting(false);
    onExistingSelect(plant);
  };

  const handleClose = () => {
    setShowExisting(false);
    onClose();
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={handleClose}
    >
      <View style={[styles.overlay, { backgroundColor: colors.overlay }]}>
        {/* The dimmed area sits under the sheet instead of wrapping it:
            a touchable ancestor claims drags, which stops the plant list
            inside from scrolling. */}
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={handleClose}
          accessibilityRole="button"
          accessibilityLabel="Close"
        />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              borderTopLeftRadius: radii.xl,
              borderTopRightRadius: radii.xl,
              paddingHorizontal: spacing.lg,
              paddingTop: spacing.lg,
              paddingBottom: spacing.xxl,
            },
          ]}
        >
          {/* Handle */}
          <View style={[styles.handle, { backgroundColor: colors.border }]} />

          <Text style={[typography.h2, { color: colors.text, marginBottom: spacing.sm }]}>
            Add plant to area
          </Text>
          <Text
            style={[
              typography.bodySmall,
              { color: colors.textSecondary, marginBottom: spacing.lg },
            ]}
          >
            Start fresh or move one you already track
          </Text>

          {/* ── New plant ── */}
          <TouchableOpacity
            style={[
              styles.option,
              {
                backgroundColor: colors.primary,
                borderRadius: radii.lg,
                padding: spacing.md,
                marginBottom: spacing.sm,
                ...shadows.sm,
              },
            ]}
            onPress={handleNew}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Add a new plant to this area"
          >
            <View
              style={[
                styles.optionIcon,
                { backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: radii.md },
              ]}
            >
              <Icon name="plus" size={24} color={colors.textOnPrimary} />
            </View>
            <View style={styles.optionText}>
              <Text style={[typography.h3, { color: colors.textOnPrimary }]}>
                New plant
              </Text>
              <Text
                style={[
                  typography.bodySmall,
                  { color: 'rgba(255,255,255,0.8)', marginTop: 2 },
                ]}
              >
                Create a new entry for this area
              </Text>
            </View>
            <Icon name="arrowRight" size={20} color={colors.textOnPrimary} />
          </TouchableOpacity>

          {/* ── Existing plant ── */}
          <TouchableOpacity
            style={[
              styles.option,
              {
                backgroundColor: colors.surfaceVariant,
                borderRadius: showExisting ? radii.lg : radii.lg,
                borderBottomLeftRadius: showExisting ? 0 : radii.lg,
                borderBottomRightRadius: showExisting ? 0 : radii.lg,
                padding: spacing.md,
                borderWidth: 1,
                borderColor: showExisting ? colors.primary : colors.border,
                borderBottomWidth: showExisting ? 0 : 1,
              },
            ]}
            onPress={handleExistingToggle}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Move an existing plant to this area"
          >
            <View
              style={[
                styles.optionIcon,
                { backgroundColor: colors.primarySoft, borderRadius: radii.md },
              ]}
            >
              <Icon name="plant" size={24} color={colors.primary} />
            </View>
            <View style={styles.optionText}>
              <Text style={[typography.h3, { color: colors.text }]}>
                Existing plant
              </Text>
              <Text
                style={[
                  typography.bodySmall,
                  { color: colors.textSecondary, marginTop: 2 },
                ]}
              >
                Move a plant from another location here
              </Text>
            </View>
            <Icon
              name={showExisting ? 'back' : 'chevronRight'}
              size={20}
              color={colors.textMuted}
            />
          </TouchableOpacity>

          {/* ── Expandable plant picker ── */}
          {showExisting && (
            <View
              style={[
                styles.existingContainer,
                {
                  backgroundColor: colors.surfaceVariant,
                  borderWidth: 1,
                  borderTopWidth: 0,
                  borderColor: colors.primary,
                  borderBottomLeftRadius: radii.lg,
                  borderBottomRightRadius: radii.lg,
                  overflow: 'hidden',
                },
              ]}
            >
              <View
                style={[
                  styles.moveFromHeader,
                  {
                    paddingHorizontal: spacing.md,
                    paddingTop: spacing.ms,
                    paddingBottom: spacing.sm,
                    borderBottomWidth: 1,
                    borderBottomColor: colors.border,
                  },
                ]}
              >
                <Icon name="area" size={16} color={colors.textSecondary} />
                <Text
                  style={[
                    typography.bodySmall,
                    { color: colors.textSecondary, marginLeft: spacing.xs, fontWeight: '500' },
                  ]}
                >
                  Move from
                </Text>
              </View>

              {loading ? (
                <View style={[styles.centered, { paddingVertical: spacing.lg }]}>
                  <ActivityIndicator size="small" color={colors.primary} />
                </View>
              ) : noAreaPlants.length === 0 ? (
                <View style={[styles.centered, { paddingVertical: spacing.lg, paddingHorizontal: spacing.md }]}>
                  <Text
                    style={[
                      typography.bodySmall,
                      { color: colors.textMuted, textAlign: 'center' },
                    ]}
                  >
                    No plants without an area yet.{'\n'}Add a plant first, then assign it here.
                  </Text>
                </View>
              ) : (
                <ScrollView
                  style={{ maxHeight: 220 }}
                  showsVerticalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                >
                  {noAreaPlants.map((plant) => (
                    <TouchableOpacity
                      key={plant.id}
                      style={[
                        styles.plantRow,
                        {
                          paddingHorizontal: spacing.md,
                          paddingVertical: spacing.ms,
                          borderBottomWidth: 1,
                          borderBottomColor: colors.border,
                        },
                      ]}
                      onPress={() => handleSelectPlant(plant)}
                      activeOpacity={0.7}
                      accessibilityRole="button"
                      accessibilityLabel={`Move ${plant.name} to this area`}
                    >
                      <Icon name="plant" size={18} color={colors.primary} />
                      <View style={{ flex: 1, marginLeft: spacing.sm }}>
                        <Text
                          style={[typography.body, { color: colors.text }]}
                          numberOfLines={1}
                        >
                          {plant.name}
                        </Text>
                        {plant.species.trim() ? (
                          <Text
                            style={[
                              typography.caption,
                              { color: colors.textSecondary, marginTop: 2 },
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
                              { color: colors.primary, marginTop: 2 },
                            ]}
                          >
                            {plant.quantity != null
                              ? `${plant.quantity} plants`
                              : 'Multiple plants'}
                          </Text>
                        )}
                      </View>
                      <Icon name="arrowRight" size={16} color={colors.textMuted} />
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              )}
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {},
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    marginBottom: 20,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  optionIcon: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  optionText: {
    flex: 1,
  },
  existingContainer: {},
  moveFromHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  centered: {
    alignItems: 'center',
  },
  plantRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
});
