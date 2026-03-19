import React, { useState, useCallback, useMemo } from 'react';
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
import { Screen, AppBar, Button, Chip, Icon, PlantDescriptionInput } from '../components';
import { useAreas } from '../data';
import type { RootStackScreenProps, MainTabScreenProps } from '../navigation/types';

type StackProps = RootStackScreenProps<'SuggestPlant'>;
type TabProps = MainTabScreenProps<'SuggestTab'>;
type Props = StackProps | TabProps;

function isStackProps(props: Props): props is StackProps {
  return 'route' in props && props.route?.params != null && 'areaId' in (props.route.params as any);
}

export const SuggestPlantScreen: React.FC<Props> = (props) => {
  const { colors, typography, spacing, radii } = useTheme();
  const { areas } = useAreas();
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

  const selectedArea = useMemo(
    () =>
      selectedAreaId ? areas.find((a) => a.id === selectedAreaId) ?? null : null,
    [areas, selectedAreaId],
  );

  const areaDisplayName = selectedArea?.name ?? preselectedAreaName ?? 'Any';

  const handleSearch = useCallback(() => {
    const trimmed = description.trim();
    if (!trimmed) {
      setError('Please describe what you\'re looking for before searching.');
      return;
    }
    setError('');

    navigation.navigate('AddPlant', {
      status: 'PLANNED',
      areaId: selectedAreaId ?? undefined,
      captureData: {
        mode: 'want' as const,
        photo: null,
        audioNote: null,
        textNote: trimmed,
      },
    });
  }, [description, selectedAreaId, navigation]);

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
          label="Find plants"
          icon="search"
          onPress={handleSearch}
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
