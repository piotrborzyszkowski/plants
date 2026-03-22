import React, { useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { useTheme } from '../theme';
import { Card, Chip, Button, MatchBadge, Icon } from '../components';
import { usePlantAISuggestionsList } from '../hooks';
import { scoreToMatchQuality } from '../services';
import type { PlantAISuggestion } from '../services';
import type { RootStackScreenProps } from '../navigation/types';

type Props = RootStackScreenProps<'PlantSuggestions'>;

export const PlantSuggestionsScreen: React.FC<Props> = ({ navigation, route }) => {
  const { colors, typography, spacing } = useTheme();
  const { captureData } = route.params;
  const { suggestions, isLoading } = usePlantAISuggestionsList(captureData);

  const handleSelectSuggestion = useCallback(
    (suggestion: PlantAISuggestion) => {
      navigation.navigate('AddPlant', { captureData });
    },
    [navigation, captureData],
  );

  const handleSkip = useCallback(() => {
    navigation.navigate('AddPlant', { captureData });
  }, [navigation, captureData]);

  const difficultyVariant = (d?: string) => {
    if (d === 'Easy') return 'ok' as const;
    if (d === 'Hard') return 'error' as const;
    return 'warn' as const;
  };

  const renderSuggestionCard = ({ item }: { item: PlantAISuggestion }) => {
    const matchQuality = scoreToMatchQuality(item.matchScore);

    const accessibleLabel = [
      item.name,
      item.difficulty ? `difficulty ${item.difficulty}` : null,
      matchQuality ? `Match: ${matchQuality}` : null,
    ]
      .filter(Boolean)
      .join(', ');

    return (
      <Card
        style={{ marginBottom: spacing.ms }}
        onPress={() => handleSelectSuggestion(item)}
      >
        <View accessible accessibilityLabel={accessibleLabel}>
          {/* Top row: name + match badge */}
          <View style={styles.topRow}>
            <Text
              style={[typography.h3, { color: colors.text, flex: 1 }]}
              numberOfLines={1}
            >
              {item.name}
            </Text>
            {matchQuality && <MatchBadge quality={matchQuality} />}
          </View>

          {/* Second row: difficulty + attributes */}
          <View style={[styles.attributeRow, { marginTop: spacing.sm, gap: spacing.sm }]}>
            {item.difficulty && (
              <Chip label={item.difficulty} variant={difficultyVariant(item.difficulty)} />
            )}
            {item.light ? (
              <View style={styles.attribute}>
                <Icon name="sun" size={14} color={colors.textSecondary} />
                <Text
                  style={[typography.caption, { color: colors.textSecondary, marginLeft: 4 }]}
                  numberOfLines={1}
                >
                  {item.light}
                </Text>
              </View>
            ) : null}
            {item.heightRange ? (
              <View style={styles.attribute}>
                <Icon name="leaf" size={14} color={colors.textSecondary} />
                <Text
                  style={[typography.caption, { color: colors.textSecondary, marginLeft: 4 }]}
                  numberOfLines={1}
                >
                  {item.heightRange}
                </Text>
              </View>
            ) : null}
          </View>

          {/* Footer: CTA */}
          <View style={[styles.footer, { marginTop: spacing.ms }]}>
            <Button
              variant="primary"
              size="sm"
              label="Add to plan"
              icon="plus"
              onPress={() => handleSelectSuggestion(item)}
            />
          </View>
        </View>
      </Card>
    );
  };

  if (isLoading) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.bg }]}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text
          style={[typography.body, { color: colors.textSecondary, marginTop: spacing.md }]}
        >
          Finding the best matches…
        </Text>
      </View>
    );
  }

  return (
    <View style={[styles.flex, { backgroundColor: colors.bg }]}>
      <FlatList
        data={suggestions}
        keyExtractor={(item, index) => `${item.name}-${index}`}
        renderItem={renderSuggestionCard}
        contentContainerStyle={{
          padding: spacing.screenPadding,
          paddingBottom: spacing.xxl,
        }}
        ListHeaderComponent={
          <Text
            style={[
              typography.bodySmall,
              { color: colors.textSecondary, marginBottom: spacing.md },
            ]}
          >
            We found {suggestions.length} plant{suggestions.length !== 1 ? 's' : ''} that
            match your description. Tap a card to proceed.
          </Text>
        }
        ListEmptyComponent={
          <View style={styles.centered}>
            <Icon name="plant" size={48} color={colors.textMuted} />
            <Text
              style={[
                typography.body,
                { color: colors.textSecondary, marginTop: spacing.md, textAlign: 'center' },
              ]}
            >
              No suggestions found.{'\n'}You can still add a plant manually.
            </Text>
          </View>
        }
      />

      {/* Bottom skip action */}
      <View
        style={[
          styles.bottomBar,
          {
            paddingHorizontal: spacing.screenPadding,
            paddingVertical: spacing.ms,
            backgroundColor: colors.bg,
            borderTopWidth: 1,
            borderTopColor: colors.border,
          },
        ]}
      >
        <Button variant="secondary" label="Skip — add manually" onPress={handleSkip} />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  attributeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
  },
  attribute: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  bottomBar: {
    alignItems: 'center',
  },
});
