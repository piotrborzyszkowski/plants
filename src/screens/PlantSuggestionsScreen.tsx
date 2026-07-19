import React, { useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  ActivityIndicator,
  StyleSheet,
  TouchableOpacity,
} from 'react-native';
import { useTheme } from '../theme';
import { Card, Chip, Button, MatchBadge, Icon, AuthGate } from '../components';
import { useAuth, useSubscription } from '../data';
import { usePlantAISuggestionsList } from '../hooks';
import { scoreToMatchQuality } from '../services';
import type { PlantAISuggestion } from '../services';
import type { RootStackScreenProps } from '../navigation/types';

type Props = RootStackScreenProps<'PlantSuggestions'>;

export const PlantSuggestionsScreen: React.FC<Props> = ({ navigation, route }) => {
  const { colors, typography, spacing, radii } = useTheme();
  const { isAuthenticated } = useAuth();
  const { isSubscribed } = useSubscription();
  const { captureData } = route.params;
  // Suggestions are an API-backed (premium) operation — only fetch once
  // signed in with an active subscription.
  const { suggestions, isLoading, isLoadingMore, hasMore, error, loadMore } =
    usePlantAISuggestionsList(isAuthenticated && isSubscribed ? captureData : undefined);

  const handleSelectSuggestion = useCallback(
    (suggestion: PlantAISuggestion) => {
      navigation.navigate('AddPlant', { captureData, suggestion });
    },
    [navigation, captureData],
  );

  const difficultyVariant = (d?: string) => {
    if (d === 'Easy') return 'ok' as const;
    if (d === 'Hard') return 'error' as const;
    return 'warn' as const;
  };

  const formatSoilPh = (item: PlantAISuggestion): string | null => {
    const parts: string[] = [];
    if (item.soilType) {
      parts.push(`Soil: ${item.soilType}`);
    }
    if (item.phMin != null && item.phMax != null) {
      let phText = `pH: ${item.phMin}–${item.phMax}`;
      if (item.phDescriptor) {
        phText += ` (${item.phDescriptor})`;
      }
      parts.push(phText);
    }
    return parts.length > 0 ? parts.join(' • ') : null;
  };

  const renderSuggestionCard = ({ item }: { item: PlantAISuggestion }) => {
    const matchQuality = scoreToMatchQuality(item.matchScore);
    const soilPhText = formatSoilPh(item);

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
          {/* Row 1: name + match badge */}
          <View style={styles.topRow}>
            <Text
              style={[typography.h3, { color: colors.text, flex: 1 }]}
              numberOfLines={1}
            >
              {item.name}
            </Text>
            {matchQuality && <MatchBadge quality={matchQuality} />}
          </View>

          {/* Row 2: difficulty + light */}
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
          </View>

          {/* Row 3: height */}
          {item.heightRange ? (
            <View style={[styles.attribute, { marginTop: spacing.sm }]}>
              <Icon name="leaf" size={14} color={colors.textSecondary} />
              <Text
                style={[typography.caption, { color: colors.textSecondary, marginLeft: 4 }]}
                numberOfLines={1}
              >
                {item.heightRange}
              </Text>
            </View>
          ) : null}

          {/* Row 4: soil & pH */}
          {soilPhText ? (
            <View style={[styles.attribute, { marginTop: spacing.sm, alignItems: 'flex-start' }]}>
              <Icon name="flask" size={14} color={colors.textSecondary} />
              <Text
                style={[typography.caption, { color: colors.textSecondary, marginLeft: 4, flex: 1 }]}
                numberOfLines={2}
              >
                {soilPhText}
              </Text>
            </View>
          ) : null}

          {/* Row 5: CTA */}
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

  const renderFooter = () => {
    if (isLoading) return null;

    return (
      <View style={{ paddingTop: spacing.lg, paddingBottom: spacing.lg }}>
        {error ? (
          <Text
            style={[
              typography.bodySmall,
              {
                color: colors.statusError,
                textAlign: 'center',
                marginBottom: spacing.ms,
              },
            ]}
          >
            {error}
          </Text>
        ) : null}

        {hasMore || error ? (
          <TouchableOpacity
            onPress={loadMore}
            disabled={isLoadingMore}
            activeOpacity={0.7}
            style={[
              styles.loadMoreButton,
              {
                backgroundColor: colors.primarySoft,
                borderRadius: radii.card,
                paddingVertical: spacing.ms,
                paddingHorizontal: spacing.md,
              },
            ]}
          >
            {isLoadingMore ? (
              <>
                <ActivityIndicator
                  size="small"
                  color={colors.primary}
                  style={{ marginRight: spacing.sm }}
                />
                <Text style={[typography.button, { color: colors.primary }]}>
                  Loading…
                </Text>
              </>
            ) : (
              <Text style={[typography.button, { color: colors.primary }]}>
                Load more
              </Text>
            )}
          </TouchableOpacity>
        ) : suggestions.length > 0 ? (
          <Text
            style={[
              typography.caption,
              { color: colors.textSecondary, textAlign: 'center' },
            ]}
          >
            No more suggestions
          </Text>
        ) : null}
      </View>
    );
  };

  const content = isLoading ? (
    <View style={[styles.centered, { backgroundColor: colors.bg }]}>
      <ActivityIndicator size="large" color={colors.primary} />
      <Text
        style={[typography.body, { color: colors.textSecondary, marginTop: spacing.md }]}
      >
        Finding the best matches…
      </Text>
    </View>
  ) : (
    <View style={[styles.flex, { backgroundColor: colors.bg }]}>
      <FlatList
        data={suggestions}
        keyExtractor={(item, index) => `${item.name}-${index}`}
        renderItem={renderSuggestionCard}
        contentContainerStyle={{
          paddingHorizontal: spacing.md,
          paddingTop: spacing.md,
          paddingBottom: spacing.lg,
        }}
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
        ListFooterComponent={renderFooter}
      />
    </View>
  );

  return (
    <AuthGate
      reason="AI plant identification and suggestions are part of Plantera Premium."
      onCancel={() => navigation.goBack()}
    >
      {content}
    </AuthGate>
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
  loadMoreButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
