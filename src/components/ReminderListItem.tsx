/**
 * ReminderListItem — expandable compact card for a reminder occurrence.
 *
 * Collapsed: shows short_name, plant_name + category, date chip.
 * Expanded: shows schedule details, description, and action buttons.
 */
import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import { useTheme } from '../theme';
import { Button } from './Button';
import type { Reminder, ReminderOccurrence, ReminderCategory } from '../models';

// ──────────────────────── Helpers ────────────────────────────────

const CATEGORY_LABELS: Record<ReminderCategory, string> = {
  watering: 'Watering',
  fertilizing: 'Fertilizing',
  pruning: 'Pruning',
  winter_maintenance: 'Winter maintenance',
  other: 'Other',
};

function formatDateChip(dateStr: string): string {
  try {
    const [year, month, day] = dateStr.split('-').map(Number);
    const d = new Date(year, month - 1, day);
    return d.toLocaleDateString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return dateStr;
  }
}

function formatMonthDay(monthDay: string): string {
  try {
    const [mm, dd] = monthDay.split('-').map(Number);
    const d = new Date(2000, mm - 1, dd);
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  } catch {
    return monthDay;
  }
}

function formatFrequency(reminder: Reminder): string {
  if (reminder.pattern_type === 'EVERY_N_WEEKS') {
    const n = reminder.every_n_weeks ?? 1;
    return n === 1 ? 'Every week' : `Every ${n} weeks`;
  }
  const t = reminder.times_per_week ?? 1;
  return t === 1 ? '1 time per week' : `${t} times per week`;
}

function canSnoozeNextWeek(reminder: Reminder): boolean {
  if (reminder.pattern_type === 'EVERY_N_WEEKS') {
    return (reminder.every_n_weeks ?? 1) > 1;
  }
  return false;
}

/**
 * Returns true when the occurrence is due today or earlier (i.e. snooze is relevant).
 * Uses local device date so "today" matches what the user sees everywhere in the app.
 */
function isOccurrenceDue(dateStr: string): boolean {
  try {
    const now = new Date();
    const todayStr =
      now.getFullYear() +
      '-' +
      String(now.getMonth() + 1).padStart(2, '0') +
      '-' +
      String(now.getDate()).padStart(2, '0');
    return dateStr <= todayStr;
  } catch {
    return false;
  }
}

// ──────────────────────── Component ──────────────────────────────

interface Props {
  occurrence: ReminderOccurrence;
  reminder: Reminder;
  onDone: (occurrenceId: string) => void;
  onSkip: (occurrenceId: string) => void;
  onSnoozeToTomorrow: (occurrenceId: string) => void;
  onSnoozeToNextWeek: (occurrenceId: string) => void;
}

export const ReminderListItem: React.FC<Props> = ({
  occurrence,
  reminder,
  onDone,
  onSkip,
  onSnoozeToTomorrow,
  onSnoozeToNextWeek,
}) => {
  const { colors, typography, spacing, radii } = useTheme();
  const [expanded, setExpanded] = useState(false);

  const toggleExpanded = useCallback(() => setExpanded((v) => !v), []);

  const handleDone = useCallback(() => onDone(occurrence.id), [onDone, occurrence.id]);
  const handleSkip = useCallback(() => onSkip(occurrence.id), [onSkip, occurrence.id]);
  const handleSnoozeToTomorrow = useCallback(
    () => onSnoozeToTomorrow(occurrence.id),
    [onSnoozeToTomorrow, occurrence.id],
  );
  const handleSnoozeToNextWeek = useCallback(
    () => onSnoozeToNextWeek(occurrence.id),
    [onSnoozeToNextWeek, occurrence.id],
  );

  const timeLabel =
    occurrence.time_of_day === '09:00' && !reminder.time_of_day
      ? '9:00 AM (default)'
      : occurrence.time_of_day;

  const isDue = isOccurrenceDue(occurrence.date);

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.surface,
          borderBottomColor: colors.border,
        },
      ]}
    >
      {/* ── Collapsed row ── */}
      <TouchableOpacity
        onPress={toggleExpanded}
        activeOpacity={0.7}
        style={[styles.row, { paddingHorizontal: spacing.screenPadding, paddingVertical: spacing.ms }]}
        accessibilityRole="button"
        accessibilityLabel={`${reminder.short_name}, ${reminder.plant_name}, ${formatDateChip(occurrence.date)}`}
        accessibilityHint={expanded ? 'Tap to collapse' : 'Tap to expand actions'}
      >
        {/* Left: name + secondary */}
        <View style={styles.leftContent}>
          <Text
            style={[typography.body, { color: colors.text, fontWeight: '600' }]}
            numberOfLines={1}
          >
            {reminder.short_name}
          </Text>
          <Text
            style={[typography.bodySmall, { color: colors.textSecondary, marginTop: 2 }]}
            numberOfLines={1}
          >
            {reminder.plant_name} · {CATEGORY_LABELS[reminder.category]}
          </Text>
        </View>

        {/* Right: date chip */}
        <View
          style={[
            styles.dateChip,
            {
              backgroundColor: colors.primarySoft,
              borderRadius: radii.md,
              paddingHorizontal: spacing.sm,
              paddingVertical: spacing.xs,
            },
          ]}
        >
          <Text style={[typography.caption, { color: colors.primary, fontWeight: '600' }]}>
            {formatDateChip(occurrence.date)}
          </Text>
        </View>
      </TouchableOpacity>

      {/* ── Expanded details ── */}
      {expanded && (
        <View
          style={[
            styles.expandedContent,
            {
              backgroundColor: colors.surfaceVariant,
              paddingHorizontal: spacing.screenPadding,
              paddingBottom: spacing.md,
              paddingTop: spacing.sm,
            },
          ]}
        >
          {/* Section 1: Schedule */}
          <View style={[styles.section, { gap: spacing.xs }]}>
            <Text style={[typography.bodySmall, { color: colors.textSecondary }]}>
              <Text style={{ fontWeight: '600', color: colors.text }}>Season: </Text>
              {formatMonthDay(reminder.start_month_day)} – {formatMonthDay(reminder.end_month_day)}
            </Text>
            <Text style={[typography.bodySmall, { color: colors.textSecondary }]}>
              <Text style={{ fontWeight: '600', color: colors.text }}>Frequency: </Text>
              {formatFrequency(reminder)}
            </Text>
            <Text style={[typography.bodySmall, { color: colors.textSecondary }]}>
              <Text style={{ fontWeight: '600', color: colors.text }}>Time: </Text>
              {timeLabel}
            </Text>
          </View>

          {/* Section 2: Description */}
          {!!reminder.description.trim() && (
            <View style={[styles.section, { marginTop: spacing.sm, gap: spacing.xs }]}>
              <Text style={[typography.bodySmall, { color: colors.text, fontWeight: '600' }]}>
                Description
              </Text>
              <Text style={[typography.bodySmall, { color: colors.textSecondary, lineHeight: 20 }]}>
                {reminder.description}
              </Text>
            </View>
          )}

          {/* Section 3: Actions */}
          <View style={[styles.actionsRow, { marginTop: spacing.md, gap: spacing.sm }]}>
            <Button
              variant="primary"
              label="Done"
              size="sm"
              onPress={handleDone}
            />
            <Button
              variant="secondary"
              label="Skip"
              size="sm"
              onPress={handleSkip}
            />
            {isDue && (
              <Button
                variant="text"
                label="Tomorrow"
                size="sm"
                onPress={handleSnoozeToTomorrow}
              />
            )}
            {isDue && canSnoozeNextWeek(reminder) && (
              <Button
                variant="text"
                label="Next week"
                size="sm"
                onPress={handleSnoozeToNextWeek}
              />
            )}
          </View>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  leftContent: {
    flex: 1,
    marginRight: 12,
  },
  dateChip: {},
  expandedContent: {},
  section: {},
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
  },
});
