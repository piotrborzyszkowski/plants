import React, { useState, useCallback, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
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

  const selectedArea = useMemo(
    () =>
      selectedAreaId ? areas.find((a) => a.id === selectedAreaId) ?? null : null,
    [areas, selectedAreaId],
  );

  const areaDisplayName = selectedArea?.name ?? preselectedAreaName ?? 'Any';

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

    navigation.navigate('PlantSuggestions', {
      captureData: {
        mode: 'want' as const,
        photo: null,
        audioNote: null,
        textNote: trimmed,
        targetAreaId: selectedAreaId,
      },
    });
  }, [description, selectedAreaId, conditionsDraft, editArea, navigation]);

  const handleBack = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: colors.bg }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 88 : 0}
    >
      {fromArea && <AppBar title="Suggest Plant" onBack={handleBack} />}
      {!fromArea && <AppBar title="Suggest Plant" />}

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
        {/* Area context — from Area details */}
        {fromArea && preselectedAreaName && (
          <View style={{ marginBottom: spacing.md }}>
            <Text
              style={[
                typography.caption,
                { color: colors.textSecondary, marginBottom: spacing.xs },
              ]}
            >
              From area
            </Text>
            <Chip label={areaDisplayName} icon="area" variant="primary" />
          </View>
        )}

        {/* Area selector — from bottom tab */}
        {!fromArea && (
          <View style={{ marginBottom: spacing.md }}>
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
                },
              ]}
              onPress={() => setShowAreaPicker(!showAreaPicker)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Select area"
            >
              <Icon name="area" size={20} color={colors.textSecondary} />
              <Text
                style={[
                  typography.body,
                  {
                    color: colors.text,
                    flex: 1,
                    marginLeft: spacing.sm,
                  },
                ]}
                numberOfLines={1}
              >
                Area: {areaDisplayName}
              </Text>
              <Icon
                name={showAreaPicker ? 'back' : 'chevronRight'}
                size={18}
                color={colors.textMuted}
              />
            </TouchableOpacity>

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
        )}

        {/* What we already know about the spot — or the few answers we
            still need. Either way, asked once and remembered. */}
        {selectedArea && !needsConditions && (
          <View style={{ marginBottom: spacing.md }}>
            <AreaConditionsSummary conditions={selectedArea.conditions} />
          </View>
        )}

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
              Sun and aspect are what decide whether a plant will thrive here.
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
            paddingVertical: spacing.ms,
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
