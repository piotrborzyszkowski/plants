/**
 * ReminderFormScreen — create or edit a reminder.
 *
 * Opened from the Reminders screen (no plant pre-selected) or from
 * Plant details (plant_id pre-filled). When editing, all fields are
 * pre-filled and the save button label changes to "Save changes".
 */
import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Platform,
} from 'react-native';
import { useTheme } from '../theme';
import { Screen, AppBar, Button, TextField } from '../components';
import { useReminders } from '../data/RemindersContext';
import { usePlants } from '../data';
import type { ReminderCategory, ReminderPatternType } from '../models';
import type { RootStackScreenProps } from '../navigation/types';

type Props = RootStackScreenProps<'ReminderForm'>;

// ──────────────────────── Constants ──────────────────────────────

const CATEGORIES: { value: ReminderCategory; label: string }[] = [
  { value: 'watering', label: 'Watering' },
  { value: 'fertilizing', label: 'Fertilizing' },
  { value: 'pruning', label: 'Pruning' },
  { value: 'winter_maintenance', label: 'Winter maintenance' },
  { value: 'other', label: 'Other' },
];

// ──────────────────────── Helpers ────────────────────────────────

function parseMonthDay(value: string): { month: string; day: string } {
  const parts = value.split('-');
  return { month: parts[0] ?? '', day: parts[1] ?? '' };
}

function buildMonthDay(month: string, day: string): string {
  const m = month.padStart(2, '0');
  const d = day.padStart(2, '0');
  return `${m}-${d}`;
}

// ──────────────────────── Sub-components ─────────────────────────

const FieldLabel: React.FC<{ label: string }> = ({ label }) => {
  const { typography, colors, spacing } = useTheme();
  return (
    <Text
      style={[
        typography.bodySmall,
        {
          color: colors.text,
          fontWeight: '600',
          marginBottom: spacing.xs,
        },
      ]}
    >
      {label}
    </Text>
  );
};

interface SegmentOption<T> {
  value: T;
  label: string;
}
function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
}: {
  options: SegmentOption<T>[];
  value: T;
  onChange: (v: T) => void;
}) {
  const { colors, typography, spacing, radii } = useTheme();
  return (
    <View
      style={[
        styles.segmentRow,
        {
          backgroundColor: colors.surfaceVariant,
          borderRadius: radii.lg,
          borderColor: colors.border,
          borderWidth: 1,
          padding: 2,
        },
      ]}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <TouchableOpacity
            key={String(opt.value)}
            style={[
              styles.segmentOption,
              {
                borderRadius: radii.md,
                paddingVertical: spacing.xs,
                paddingHorizontal: spacing.sm,
                backgroundColor: active ? colors.primary : 'transparent',
              },
            ]}
            onPress={() => onChange(opt.value)}
            activeOpacity={0.7}
          >
            <Text
              style={[
                typography.bodySmall,
                {
                  color: active ? colors.textOnPrimary : colors.textSecondary,
                  fontWeight: active ? '600' : '400',
                },
              ]}
            >
              {opt.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

// ──────────────────────── CategoryChipPicker ─────────────────────

/**
 * Horizontally scrollable chip-style category picker.
 * Each chip is pill-shaped (~40 px tall, 16 px horizontal padding).
 * Long labels are truncated with an ellipsis.
 * The selected chip is automatically scrolled into view.
 */
function CategoryChipPicker({
  value,
  onChange,
}: {
  value: ReminderCategory;
  onChange: (v: ReminderCategory) => void;
}) {
  const { colors, typography, spacing, radii } = useTheme();
  const scrollRef = useRef<ScrollView>(null);

  const handlePress = (cat: ReminderCategory, index: number) => {
    onChange(cat);
    // Scroll so the tapped chip is visible. Using a generous x-offset estimate.
    scrollRef.current?.scrollTo({ x: Math.max(0, index * 120 - 40), animated: true });
  };

  return (
    <ScrollView
      ref={scrollRef}
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ gap: spacing.sm, paddingHorizontal: 2 }}
    >
      {CATEGORIES.map((opt, idx) => {
        const active = opt.value === value;
        return (
          <TouchableOpacity
            key={opt.value}
            onPress={() => handlePress(opt.value, idx)}
            activeOpacity={0.7}
            accessibilityRole="radio"
            accessibilityState={{ checked: active }}
            style={[
              styles.categoryChip,
              {
                height: 40,
                paddingHorizontal: 16,
                borderRadius: radii.pill,
                backgroundColor: active ? colors.primary : '#F4F7F2',
                borderWidth: active ? 0 : 1,
                borderColor: '#D1D9CC',
                justifyContent: 'center',
                alignItems: 'center',
              },
            ]}
          >
            <Text
              style={[
                typography.bodySmall,
                {
                  color: active ? colors.textOnPrimary : '#576159',
                  fontWeight: active ? '600' : '400',
                  maxWidth: 140,
                },
              ]}
              numberOfLines={1}
              ellipsizeMode="tail"
            >
              {opt.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

// ──────────────────────── Main screen ────────────────────────────

export const ReminderFormScreen: React.FC<Props> = ({ navigation, route }) => {
  const { colors, typography, spacing, radii } = useTheme();
  const { createReminder, editReminder } = useReminders();
  const { plants } = usePlants();

  const existingReminder = route.params?.reminder;
  const prefilledPlantId = route.params?.plantId;
  const isEdit = !!existingReminder;

  // ── Form state ──
  const defaultCategoryLabel = CATEGORIES.find((c) => c.value === (existingReminder?.category ?? 'watering'))?.label ?? '';
  const [shortName, setShortName] = useState(existingReminder?.short_name ?? (isEdit ? '' : defaultCategoryLabel));
  const [nameEdited, setNameEdited] = useState(isEdit || !!existingReminder?.short_name);
  const [category, setCategory] = useState<ReminderCategory>(
    existingReminder?.category ?? 'watering',
  );
  const [patternType, setPatternType] = useState<ReminderPatternType>(
    existingReminder?.pattern_type ?? 'EVERY_N_WEEKS',
  );
  const [everyNWeeks, setEveryNWeeks] = useState(
    String(existingReminder?.every_n_weeks ?? '2'),
  );
  const [timesPerWeek, setTimesPerWeek] = useState(
    String(existingReminder?.times_per_week ?? '2'),
  );

  const startParsed = parseMonthDay(existingReminder?.start_month_day ?? '03-01');
  const endParsed = parseMonthDay(existingReminder?.end_month_day ?? '10-31');

  const [startMonth, setStartMonth] = useState(startParsed.month);
  const [startDay, setStartDay] = useState(startParsed.day);
  const [endMonth, setEndMonth] = useState(endParsed.month);
  const [endDay, setEndDay] = useState(endParsed.day);

  const [timeOfDay, setTimeOfDay] = useState(existingReminder?.time_of_day ?? '');
  const [description, setDescription] = useState(existingReminder?.description ?? '');

  const [selectedPlantId, setSelectedPlantId] = useState<string>(
    existingReminder?.plant_id ?? prefilledPlantId ?? (plants[0]?.id ?? ''),
  );

  const handleCategoryChange = useCallback((newCategory: ReminderCategory) => {
    setCategory(newCategory);
    if (!nameEdited) {
      const label = CATEGORIES.find((c) => c.value === newCategory)?.label ?? '';
      setShortName(label);
    }
  }, [nameEdited]);

  const handleNameChange = useCallback((text: string) => {
    setShortName(text);
    setNameEdited(true);
  }, []);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedPlant = useMemo(
    () => plants.find((p) => p.id === selectedPlantId),
    [plants, selectedPlantId],
  );

  // ── Validation ──
  const isValid = useMemo(() => {
    if (!shortName.trim()) return false;
    if (!selectedPlantId) return false;
    if (!startMonth || !startDay || !endMonth || !endDay) return false;
    return true;
  }, [shortName, selectedPlantId, startMonth, startDay, endMonth, endDay]);

  // ── Submit ──
  const handleSave = useCallback(async () => {
    if (!isValid || !selectedPlant) return;
    setError(null);
    setSaving(true);
    try {
      const input = {
        plant_id: selectedPlant.id,
        plant_name: selectedPlant.name,
        category,
        short_name: shortName.trim(),
        description: description.trim(),
        pattern_type: patternType,
        every_n_weeks: patternType === 'EVERY_N_WEEKS' ? Number(everyNWeeks) || 1 : undefined,
        times_per_week: patternType === 'TIMES_PER_WEEK' ? Number(timesPerWeek) || 1 : undefined,
        start_month_day: buildMonthDay(startMonth, startDay),
        end_month_day: buildMonthDay(endMonth, endDay),
        time_of_day: timeOfDay.trim() || undefined,
        active: true,
      };

      if (isEdit && existingReminder) {
        await editReminder(existingReminder.id, input);
      } else {
        await createReminder(input);
      }
      navigation.goBack();
    } catch (err) {
      console.error('[ReminderForm] Save failed:', err);
      setError('Something went wrong. Please try again.');
    } finally {
      setSaving(false);
    }
  }, [
    isValid,
    selectedPlant,
    category,
    shortName,
    description,
    patternType,
    everyNWeeks,
    timesPerWeek,
    startMonth,
    startDay,
    endMonth,
    endDay,
    timeOfDay,
    isEdit,
    existingReminder,
    editReminder,
    createReminder,
    navigation,
  ]);

  const handleCancel = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  // ── Render ──
  return (
    <Screen>
      <AppBar
        title={isEdit ? 'Edit reminder' : 'New reminder'}
        onBack={handleCancel}
      />
      <ScrollView
        style={styles.flex}
        contentContainerStyle={[styles.content, { padding: spacing.screenPadding, paddingBottom: spacing.xxl }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Plant selector (only shown when not pre-filled from plant detail) */}
        {!prefilledPlantId && !isEdit && (
          <View style={[styles.field, { marginBottom: spacing.md }]}>
            <FieldLabel label="Plant" />
            {plants.length === 0 ? (
              <Text style={[typography.body, { color: colors.textMuted }]}>
                No plants available. Add a plant first.
              </Text>
            ) : (
              <View
                style={[
                  styles.plantPicker,
                  {
                    borderColor: colors.border,
                    borderRadius: radii.lg,
                    backgroundColor: colors.surfaceVariant,
                  },
                ]}
              >
                {plants.map((p) => {
                  const selected = p.id === selectedPlantId;
                  return (
                    <TouchableOpacity
                      key={p.id}
                      style={[
                        styles.plantOption,
                        {
                          paddingVertical: spacing.sm,
                          paddingHorizontal: spacing.md,
                          backgroundColor: selected ? colors.primarySoft : 'transparent',
                          borderBottomColor: colors.border,
                        },
                      ]}
                      onPress={() => setSelectedPlantId(p.id)}
                      activeOpacity={0.7}
                    >
                      <Text
                        style={[
                          typography.body,
                          { color: selected ? colors.primary : colors.text, fontWeight: selected ? '600' : '400' },
                        ]}
                        numberOfLines={1}
                      >
                        {p.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
          </View>
        )}

        {/* Category — horizontal chip picker */}
        <View style={[styles.field, { marginBottom: spacing.md }]}>
          <FieldLabel label="Category" />
          <CategoryChipPicker
            value={category}
            onChange={handleCategoryChange}
          />
        </View>

        {/* Name */}
        <View style={[styles.field, { marginBottom: spacing.md }]}>
          <FieldLabel label="Name" />
          <TextField
            value={shortName}
            onChangeText={handleNameChange}
            placeholder="e.g. Water monstera"
          />
        </View>

        {/* Frequency type */}
        <View style={[styles.field, { marginBottom: spacing.md }]}>
          <FieldLabel label="Frequency type" />
          <SegmentedControl
            options={[
              { value: 'EVERY_N_WEEKS', label: 'Every N weeks' },
              { value: 'TIMES_PER_WEEK', label: 'X times per week' },
            ]}
            value={patternType}
            onChange={setPatternType}
          />
        </View>

        {/* Frequency value */}
        <View style={[styles.field, { marginBottom: spacing.md }]}>
          {patternType === 'EVERY_N_WEEKS' ? (
            <>
              <FieldLabel label="Every (weeks)" />
              <TextField
                value={everyNWeeks}
                onChangeText={setEveryNWeeks}
                placeholder="e.g. 2"
                keyboardType="number-pad"
              />
            </>
          ) : (
            <>
              <FieldLabel label="Times per week" />
              <TextField
                value={timesPerWeek}
                onChangeText={setTimesPerWeek}
                placeholder="e.g. 2"
                keyboardType="number-pad"
              />
            </>
          )}
        </View>

        {/* Season window */}
        <View style={[styles.field, { marginBottom: spacing.md }]}>
          <FieldLabel label="Season start (Month – Day)" />
          <View style={[styles.dateRow, { gap: spacing.sm }]}>
            <View style={styles.dateInput}>
              <TextField
                value={startMonth}
                onChangeText={setStartMonth}
                placeholder="MM"
                keyboardType="number-pad"
                maxLength={2}
              />
            </View>
            <Text style={[typography.body, { color: colors.textSecondary, alignSelf: 'center' }]}>–</Text>
            <View style={styles.dateInput}>
              <TextField
                value={startDay}
                onChangeText={setStartDay}
                placeholder="DD"
                keyboardType="number-pad"
                maxLength={2}
              />
            </View>
          </View>
        </View>

        <View style={[styles.field, { marginBottom: spacing.md }]}>
          <FieldLabel label="Season end (Month – Day)" />
          <View style={[styles.dateRow, { gap: spacing.sm }]}>
            <View style={styles.dateInput}>
              <TextField
                value={endMonth}
                onChangeText={setEndMonth}
                placeholder="MM"
                keyboardType="number-pad"
                maxLength={2}
              />
            </View>
            <Text style={[typography.body, { color: colors.textSecondary, alignSelf: 'center' }]}>–</Text>
            <View style={styles.dateInput}>
              <TextField
                value={endDay}
                onChangeText={setEndDay}
                placeholder="DD"
                keyboardType="number-pad"
                maxLength={2}
              />
            </View>
          </View>
        </View>

        {/* Time of day */}
        <View style={[styles.field, { marginBottom: spacing.md }]}>
          <FieldLabel label="Time" />
          <TextField
            value={timeOfDay}
            onChangeText={setTimeOfDay}
            placeholder="HH:MM (e.g. 09:00)"
            keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'default'}
          />
          <Text style={[typography.caption, { color: colors.textMuted, marginTop: spacing.xs }]}>
            If empty, reminders will default to 9:00 AM
          </Text>
        </View>

        {/* Description */}
        <View style={[styles.field, { marginBottom: spacing.md }]}>
          <FieldLabel label="Description" />
          <TextField
            value={description}
            onChangeText={setDescription}
            placeholder="Optional details for this reminder"
            multiline
            numberOfLines={3}
          />
        </View>

        {/* Error */}
        {!!error && (
          <Text
            style={[
              typography.bodySmall,
              { color: colors.statusError, marginBottom: spacing.md, textAlign: 'center' },
            ]}
          >
            {error}
          </Text>
        )}

        {/* Actions */}
        <View style={[styles.actions, { gap: spacing.sm }]}>
          <Button
            variant="primary"
            label={saving ? 'Saving…' : isEdit ? 'Save changes' : 'Save'}
            onPress={handleSave}
            disabled={!isValid || saving}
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
  flex: { flex: 1 },
  content: { flexGrow: 1 },
  field: {},
  segmentRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  segmentOption: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  dateInput: {
    width: 70,
  },
  plantPicker: {
    borderWidth: 1,
    overflow: 'hidden',
    maxHeight: 200,
  },
  plantOption: {
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  actions: {},
  categoryChip: {
    flexShrink: 0,
  },
});
