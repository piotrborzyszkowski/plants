import React, { useContext, useState, useCallback, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomTabBarHeightContext } from '@react-navigation/bottom-tabs';
import { useTheme } from '../theme';
import {
  AppBar,
  AreaConditionsForm,
  AreaConditionsSummary,
  Button,
  Card,
  Chip,
  Icon,
  PlantDescriptionInput,
  SpotPicker,
} from '../components';
import { hasCompletePlacement } from '../services';
import type { AreaConditions } from '../models';
import { useAreas, useData } from '../data';
import type { RootStackScreenProps, MainTabScreenProps } from '../navigation/types';

type StackProps = RootStackScreenProps<'SuggestPlant'>;
type TabProps = MainTabScreenProps<'SuggestTab'>;
type Props = StackProps | TabProps;

export const SuggestPlantScreen: React.FC<Props> = (props) => {
  const { colors, typography, spacing, radii } = useTheme();
  const insets = useSafeAreaInsets();
  /** Set when this screen is a tab; undefined when it was pushed. */
  const tabBarHeight = useContext(BottomTabBarHeightContext);
  const { areas } = useAreas();
  const { editArea } = useData();
  const navigation = props.navigation as any;

  const routeParams = (props.route?.params ?? {}) as {
    areaId?: string;
    areaName?: string;
  };

  const fromArea = !!routeParams.areaId;
  const preselectedAreaId = routeParams.areaId ?? null;
  const preselectedAreaName = routeParams.areaName ?? null;

  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const [selectedAreaId, setSelectedAreaId] = useState<string | null>(
    preselectedAreaId,
  );
  const [showAreaPicker, setShowAreaPicker] = useState(false);
  /**
   * Answers to the just-in-time prompt below, held until the search so
   * the user can change their mind without a write per tap.
   */
  const [conditionsDraft, setConditionsDraft] = useState<AreaConditions | null>(null);
  const [savingConditions, setSavingConditions] = useState(false);
  /** A photo of the place, taken for this search. */
  const [spotPhoto, setSpotPhoto] = useState<string | null>(null);
  /** On by default: it is what the user almost always wants, and the
      area screen can undo it in a tap. */
  const [saveSpotPhoto, setSaveSpotPhoto] = useState(true);

  const selectedArea = useMemo(
    () =>
      selectedAreaId ? areas.find((a) => a.id === selectedAreaId) ?? null : null,
    [areas, selectedAreaId],
  );

  /**
   * The spot's facts are what make a suggestion fit, so when the chosen
   * area is missing the ones the API needs, ask for exactly those —
   * here, in place, rather than sending a vaguer request.
   */
  const needsConditions = !!selectedArea && !hasCompletePlacement(selectedArea.conditions);

  useEffect(() => {
    setConditionsDraft(
      needsConditions ? selectedArea?.conditions ?? { setting: 'outdoor' } : null,
    );
  }, [needsConditions, selectedArea]);

  const handleSearch = useCallback(async () => {
    const trimmed = description.trim();
    if (!trimmed) {
      setError('Please describe what you\'re looking for before searching.');
      return;
    }
    setError('');

    // Answered once, kept on the area — the next search for this spot
    // will not ask again. Saved before navigating, since the request is
    // assembled from what is on disk.
    if (selectedAreaId && conditionsDraft && hasCompletePlacement(conditionsDraft)) {
      setSavingConditions(true);
      try {
        await editArea(selectedAreaId, { conditions: conditionsDraft });
      } catch (err) {
        // Not worth blocking the search over: the request simply goes
        // without a placement, exactly as it would have anyway.
        console.warn('[SuggestPlant] Could not save area conditions:', err);
      } finally {
        setSavingConditions(false);
      }
    }

    // Offered, and on by default — a photo of a spot is worth keeping.
    if (spotPhoto && saveSpotPhoto && selectedAreaId && !selectedArea?.photoUri) {
      try {
        await editArea(selectedAreaId, { photoUri: spotPhoto });
      } catch (err) {
        console.warn('[SuggestPlant] Could not save the spot photo:', err);
      }
    }

    navigation.navigate('PlantSuggestions', {
      captureData: {
        mode: 'want' as const,
        // Shows the **place**, not a plant — which is what the suggest
        // endpoint reads it as.
        photo: spotPhoto,
        audioNote: null,
        textNote: trimmed,
        targetAreaId: selectedAreaId,
      },
    });
  }, [
    description,
    selectedAreaId,
    selectedArea?.photoUri,
    conditionsDraft,
    spotPhoto,
    saveSpotPhoto,
    editArea,
    navigation,
  ]);

  const handleBack = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: colors.bg }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 88 : 0}
    >
      {/* Reached from an area it can go back to; as a tab it is a root. */}
      <AppBar
        title="Suggest Plant"
        onBack={fromArea ? handleBack : undefined}
      />

      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.scrollContent,
          {
            padding: spacing.screenPadding,
            paddingBottom: spacing.xxl + 80,
          },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Where this is for — the area if there is one, a photo of the
            place if there is not. */}
        <View style={{ marginBottom: spacing.md }}>
          <SpotPicker
            areas={areas}
            selectedAreaId={selectedAreaId}
            onSelectArea={setSelectedAreaId}
            photoUri={spotPhoto}
            onChangePhoto={setSpotPhoto}
            saveToArea={saveSpotPhoto}
            onChangeSaveToArea={setSaveSpotPhoto}
            onPressArea={() => setShowAreaPicker(!showAreaPicker)}
          />

            {showAreaPicker && (
              <View
                style={[
                  styles.areaPicker,
                  {
                    backgroundColor: colors.surface,
                    borderWidth: 1,
                    borderColor: colors.border,
                    borderRadius: radii.lg,
                    padding: spacing.ms,
                    marginTop: spacing.xs,
                    gap: spacing.sm,
                  },
                ]}
              >
                <TouchableOpacity
                  style={[
                    styles.areaOption,
                    {
                      backgroundColor: !selectedAreaId
                        ? colors.primarySoft
                        : colors.surfaceVariant,
                      borderRadius: radii.md,
                      paddingHorizontal: spacing.md,
                      paddingVertical: spacing.sm,
                    },
                  ]}
                  onPress={() => {
                    setSelectedAreaId(null);
                    setShowAreaPicker(false);
                  }}
                  activeOpacity={0.7}
                >
                  <Text
                    style={[
                      typography.bodySmall,
                      {
                        color: !selectedAreaId
                          ? colors.primary
                          : colors.textSecondary,
                      },
                    ]}
                  >
                    Any area
                  </Text>
                </TouchableOpacity>

                {areas.map((area) => (
                  <TouchableOpacity
                    key={area.id}
                    style={[
                      styles.areaOption,
                      {
                        backgroundColor:
                          selectedAreaId === area.id
                            ? colors.primarySoft
                            : colors.surfaceVariant,
                        borderRadius: radii.md,
                        paddingHorizontal: spacing.md,
                        paddingVertical: spacing.sm,
                      },
                    ]}
                    onPress={() => {
                      setSelectedAreaId(area.id);
                      setShowAreaPicker(false);
                    }}
                    activeOpacity={0.7}
                  >
                    <Text
                      style={[
                        typography.bodySmall,
                        {
                          color:
                            selectedAreaId === area.id
                              ? colors.primary
                              : colors.text,
                          fontWeight:
                            selectedAreaId === area.id ? '600' : '400',
                        },
                      ]}
                      numberOfLines={1}
                    >
                      {area.name}
                    </Text>
                  </TouchableOpacity>
                ))}

                {areas.length === 0 && (
                  <Text
                    style={[
                      typography.caption,
                      { color: colors.textMuted, textAlign: 'center' },
                    ]}
                  >
                    No areas created yet
                  </Text>
                )}
              </View>
            )}
        </View>

        {/* The few answers the API needs and this area is still
            missing. Asked once, remembered on the area. */}
        {selectedArea && conditionsDraft && (
          <Card style={{ marginBottom: spacing.md }}>
            <Text
              style={[typography.bodySmall, { color: colors.text, fontWeight: '600' }]}
            >
              Tell us about {selectedArea.name}
            </Text>
            <Text
              style={[
                typography.caption,
                { color: colors.textSecondary, marginTop: spacing.xs, marginBottom: spacing.md },
              ]}
            >
              Sun hours and direction are what decide whether a plant will thrive here.
              We'll remember them for this area.
            </Text>
            <AreaConditionsForm
              value={conditionsDraft}
              onChange={setConditionsDraft}
              fields="required"
              hideSetting={!!selectedArea.conditions}
              compact
            />
          </Card>
        )}

        {/* Main input */}
        <PlantDescriptionInput
          value={description}
          onChangeText={(text) => {
            setDescription(text);
            if (error) setError('');
          }}
          error={error}
        />
      </ScrollView>

      {/* Sticky search button */}
      <View
        style={[
          styles.bottomAction,
          {
            paddingHorizontal: spacing.screenPadding,
            paddingTop: spacing.ms,
            // Pushed clear of the home indicator when this screen is a
            // pushed one; as a tab, the tab bar below already covers it.
            paddingBottom: tabBarHeight
              ? spacing.ms
              : Math.max(insets.bottom, spacing.ms),
            backgroundColor: colors.bg,
            borderTopWidth: 1,
            borderTopColor: colors.border,
          },
        ]}
      >
        <Button
          variant="primary"
          label={savingConditions ? 'Saving…' : 'Find plants'}
          icon="search"
          onPress={handleSearch}
          disabled={savingConditions}
        />
      </View>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
  },
  areaRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  areaPicker: {},
  areaOption: {},
  bottomAction: {
    width: '100%',
    alignItems: 'center',
  },
});
