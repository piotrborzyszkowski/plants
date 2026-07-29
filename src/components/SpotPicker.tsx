import React, { useEffect, useRef } from 'react';
import { Animated, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useTheme } from '../theme';
import { Icon } from './Icon';
import { PhotoPickerField } from './PhotoPickerField';
import { AreaConditionsSummary } from './AreaConditionsForm';
import type { Area } from '../models';

/**
 * Where a suggestion is for.
 *
 * **The area is the better answer.** It carries a name, a description,
 * structured placement (sun hours, aspect, shelter) and the plants
 * already growing there; a photo is rich but unstructured, and makes the
 * model infer what the area already states. So these are not two equal
 * options side by side — the area is recommended, and the photo is the
 * fallback for a spot that is not an area yet: an unnamed corner, a
 * friend's balcony, a shop aisle.
 *
 * It is always a photo of the **place**. The word "plant" appears
 * nowhere in this control, because the endpoint reads it as the area.
 *
 * Emphasis follows the information: with an area chosen the photo row
 * is collapsed and quiet; without one it opens up, because it has
 * become the only thing describing the spot.
 */
interface Props {
  areas: Area[];
  selectedAreaId: string | null;
  onSelectArea: (areaId: string | null) => void;
  /** A photo taken for *this* search. */
  photoUri: string | null;
  onChangePhoto: (uri: string | null) => void;
  /** Whether to keep this photo on the area. Default on. */
  saveToArea: boolean;
  onChangeSaveToArea: (next: boolean) => void;
  /** Opens the caller's own area picker. */
  onPressArea: () => void;
}

export const SpotPicker: React.FC<Props> = ({
  areas,
  selectedAreaId,
  onSelectArea,
  photoUri,
  onChangePhoto,
  saveToArea,
  onChangeSaveToArea,
  onPressArea,
}) => {
  const { colors, typography, spacing, radii } = useTheme();

  const selectedArea = selectedAreaId
    ? areas.find((a) => a.id === selectedAreaId) ?? null
    : null;

  // Promoted when nothing else describes the spot.
  const promoted = !selectedArea;

  const expansion = useRef(new Animated.Value(promoted ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(expansion, {
      toValue: promoted ? 1 : 0,
      duration: 200,
      useNativeDriver: false,
    }).start();
  }, [promoted, expansion]);

  return (
    <View>
      <Text
        style={[
          typography.bodySmall,
          { color: colors.text, fontWeight: '600', marginBottom: spacing.sm },
        ]}
      >
        Where is this for?
      </Text>

      <TouchableOpacity
        style={[
          styles.areaRow,
          {
            backgroundColor: colors.surface,
            borderWidth: 1,
            borderColor: colors.border,
            borderRadius: radii.lg,
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.ms,
            gap: spacing.sm,
          },
        ]}
        onPress={onPressArea}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={`Area: ${selectedArea?.name ?? 'Any'}. Tap to change.`}
      >
        <Icon name="area" size={20} color={colors.textSecondary} />
        <View style={{ flex: 1 }}>
          <Text style={[typography.body, { color: colors.text }]} numberOfLines={1}>
            {selectedArea?.name ?? 'Any spot'}
          </Text>
          {/* The app showing its work: these are the facts that will
              actually shape the suggestion. */}
          {selectedArea?.conditions ? (
            <View style={{ marginTop: spacing.xs }}>
              <AreaConditionsSummary conditions={selectedArea.conditions} />
            </View>
          ) : (
            <Text style={[typography.caption, { color: colors.textMuted, marginTop: 2 }]}>
              {areas.length
                ? 'An area is the best description of a spot.'
                : 'You can create areas in My plants.'}
            </Text>
          )}
        </View>
        <Icon name="chevronRight" size={18} color={colors.textMuted} />
      </TouchableOpacity>

      {/* Never unmounted, only resized: the control must not vanish
          under the user's finger, and a photo already taken survives
          picking an area. */}
      <Animated.View
        style={{
          marginTop: spacing.sm,
          paddingVertical: expansion.interpolate({
            inputRange: [0, 1],
            outputRange: [0, spacing.sm],
          }),
        }}
      >
        <PhotoPickerField
          value={photoUri}
          onChange={onChangePhoto}
          label={photoUri ? 'Photo of the spot' : 'Add a photo of the spot'}
          hint={
            photoUri
              ? undefined
              : promoted
                ? 'No area picked — a photo tells us what it looks like.'
                : 'Optional — helps if this corner differs from the rest.'
          }
          variant={promoted && !photoUri ? 'tile' : 'row'}
        />

        {/* Worth keeping, and cheap to undo from the area screen. */}
        {!!photoUri && !!selectedArea && !selectedArea.photoUri && (
          <TouchableOpacity
            style={[styles.checkRow, { marginTop: spacing.sm, gap: spacing.sm }]}
            onPress={() => onChangeSaveToArea(!saveToArea)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: saveToArea }}
            accessibilityLabel={`Also save this photo to ${selectedArea.name}`}
          >
            <View
              style={[
                styles.checkbox,
                {
                  borderColor: saveToArea ? colors.primary : colors.border,
                  backgroundColor: saveToArea ? colors.primary : 'transparent',
                  borderRadius: radii.sm,
                },
              ]}
            >
              {saveToArea && <Icon name="check" size={12} color="#FFFFFF" />}
            </View>
            <Text style={[typography.caption, { color: colors.textSecondary, flex: 1 }]}>
              Also save to {selectedArea.name}
            </Text>
          </TouchableOpacity>
        )}
      </Animated.View>

      {/* Escape hatch when an area was picked from a deep link and the
          user meant somewhere else entirely. */}
      {!!selectedArea && (
        <TouchableOpacity
          onPress={() => onSelectArea(null)}
          style={{ marginTop: spacing.xs }}
          accessibilityRole="button"
        >
          <Text style={[typography.caption, { color: colors.textSecondary }]}>
            Not for a saved area? Clear it.
          </Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  areaRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  checkbox: {
    width: 18,
    height: 18,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
