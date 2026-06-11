/**
 * RemindersScreen — global reminders list.
 *
 * Shows the next 20 upcoming occurrences across all plants,
 * paginated by "Load more". Each item is expandable with actions.
 */
import React, { useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { useTheme } from '../theme';
import { Screen, AppBar, Button, Illustration } from '../components';
import { ReminderListItem } from '../components/ReminderListItem';
import { useReminders } from '../data/RemindersContext';
import type { Reminder, ReminderOccurrence } from '../models';
import type { MainTabScreenProps } from '../navigation/types';

type Props = MainTabScreenProps<'Reminders'>;

export const RemindersScreen: React.FC<Props> = ({ navigation }) => {
  const { colors, typography, spacing } = useTheme();
  const {
    upcomingOccurrences,
    reminders,
    loading,
    loadMore,
    hasMore,
    markDone,
    markSkipped,
    snoozeToTomorrow,
    snoozeToNextWeek,
  } = useReminders();

  // Build a map for quick reminder lookup
  const reminderMap = React.useMemo(
    () => new Map<string, Reminder>(reminders.map((r) => [r.id, r])),
    [reminders],
  );

  const handleAddReminder = useCallback(() => {
    navigation.navigate('ReminderForm', {});
  }, [navigation]);

  const renderItem = useCallback(
    ({ item }: { item: ReminderOccurrence }) => {
      const reminder = reminderMap.get(item.reminder_id);
      if (!reminder) return null;
      return (
        <ReminderListItem
          occurrence={item}
          reminder={reminder}
          onDone={markDone}
          onSkip={markSkipped}
          onSnoozeToTomorrow={snoozeToTomorrow}
          onSnoozeToNextWeek={snoozeToNextWeek}
        />
      );
    },
    [reminderMap, markDone, markSkipped, snoozeToTomorrow, snoozeToNextWeek],
  );

  const renderFooter = useCallback(() => {
    if (!hasMore) return null;
    return (
      <View style={[styles.footerBtn, { padding: spacing.md }]}>
        <Button variant="secondary" label="Load more" onPress={loadMore} />
      </View>
    );
  }, [hasMore, loadMore, spacing.md]);

  const renderEmpty = useCallback(() => {
    if (loading) return null;
    return (
      <View style={[styles.empty, { paddingHorizontal: spacing.screenPadding }]}>
        <Illustration name="emptyReminders" size={160} />
        <Text
          style={[
            typography.h3,
            { color: colors.text, marginTop: spacing.md, textAlign: 'center' },
          ]}
        >
          All caught up
        </Text>
        <Text
          style={[
            typography.body,
            { color: colors.textSecondary, marginTop: spacing.sm, textAlign: 'center' },
          ]}
        >
          No upcoming reminders. Add reminders to a plant to get started.
        </Text>
      </View>
    );
  }, [loading, colors, typography, spacing]);

  if (loading) {
    return (
      <Screen>
        <AppBar title="Reminders" />
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <AppBar
        title="Reminders"
        rightAction={
          <Button
            variant="icon"
            icon="plus"
            label="Add reminder"
            onPress={handleAddReminder}
          />
        }
      />
      <FlatList
        data={upcomingOccurrences}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        ListEmptyComponent={renderEmpty}
        ListFooterComponent={renderFooter}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={
          upcomingOccurrences.length === 0 ? styles.emptyContainer : undefined
        }
      />
    </Screen>
  );
};

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  empty: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyContainer: {
    flexGrow: 1,
  },
  footerBtn: {
    alignItems: 'center',
  },
});
