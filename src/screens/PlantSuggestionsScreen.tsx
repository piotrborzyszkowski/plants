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
import { useAuth, useSubscription, useConditions } from '../data';
import { usePlantCandidates } from '../hooks';
import { candidateBand, describeSize, describeSun, isPetSafe } from '../api';
import type { CandidateSummary } from '../api';
import type { RootStackScreenProps } from '../navigation/types';

type Props = RootStackScreenProps<'PlantSuggestions'>;

/** Water drops, from the enum — never from prose. */
const WATERING_LABEL = {
  low: 'Low water',
  moderate: 'Average water',
  high: 'Thirsty',
} as const;

export const PlantSuggestionsScreen: React.FC<Props> = ({ navigation, route }) => {
  const { colors, typography, spacing, radii } = useTheme();
  const { isAuthenticated } = useAuth();
  const { isSubscribed } = useSubscription();
  // No area in hand here. When the capture names one, `aiSuggestions`
  // resolves that area's own climate and overrides this value.
  const { defaultConditions } = useConditions();
  const { captureData } = route.params;

  // Candidates are an API-backed (premium) operation — only fetch once
  // signed in with an active subscription.
  const {
    candidates,
    isLoading,
    isLoadingMore,
    hasMore,
    error,
    guidance,
    isEmptyResult,
    loadMore,
  } = usePlantCandidates(
    isAuthenticated && isSubscribed ? captureData : undefined,
    defaultConditions,
  );

  const handleSelectCandidate = useCallback(
    (candidate: CandidateSummary) => {
      // Phase two — the full profile — is fetched on the next screen,
      // for this one plant only.
      navigation.navigate('AddPlant', { captureData, candidate });
    },
    [navigation, captureData],
  );

  const difficultyVariant = (d: CandidateSummary['difficulty']) => {
    if (d === 'Easy') return 'ok' as const;
    if (d === 'Hard') return 'error' as const;
    return 'warn' as const;
  };

  const renderCandidateCard = ({ item }: { item: CandidateSummary }) => {
    const band = candidateBand(item);
    const sun = describeSun(item.sun);
    // Only claim pet-safe when the data actually says so: an unknown
    // value is never filtered out server-side (contract §5.3).
    const petSafe = isPetSafe(item);

    return (
      <Card style={{ marginBottom: spacing.md }}>
        <View style={{ padding: spacing.md }}>
          {/* Row 1: name + score band */}
          <View style={styles.headerRow}>
            <View style={styles.flex}>
              <Text style={[typography.h3, { color: colors.text }]}>
                {item.identity.commonName}
              </Text>
              <Text
                style={[
                  typography.caption,
                  { color: colors.textSecondary, fontStyle: 'italic' },
                ]}
              >
                {item.identity.botanicalName}
                {item.identity.cultivar ? ` ${item.identity.cultivar}` : ''}
              </Text>
            </View>
            {band && <MatchBadge band={band} />}
          </View>

          {/* Local names — how someone recognises a plant they already know */}
          {item.identity.alsoKnownAs.length > 0 && (
            <Text
              style={[
                typography.caption,
                { color: colors.textSecondary, marginTop: spacing.xs },
              ]}
            >
              also known as {item.identity.alsoKnownAs.join(', ')}
            </Text>
          )}

          {/* Headline — one of only two free-text fields left in v4 */}
          <Text
            style={[typography.body, { color: colors.text, marginTop: spacing.sm }]}
          >
            {item.headline}
          </Text>

          {/* Row 2: enum-driven chips */}
          <View style={[styles.chipRow, { marginTop: spacing.ms, gap: spacing.xs }]}>
            <Chip label={item.difficulty} variant={difficultyVariant(item.difficulty)} />
            <Chip label={WATERING_LABEL[item.wateringNeed]} />
            {!!sun && <Chip label={sun} />}
            {item.foliageRetention === 'evergreen' && <Chip label="Evergreen" />}
            {petSafe && <Chip label="Pet safe" variant="ok" />}
            {item.safety.thorny && <Chip label="Thorny" variant="warn" />}
            {/* null hardiness means unknown — show nothing at all */}
            {item.hardiness?.survivesWinterOutdoors && (
              <Chip
                label={item.hardiness.borderline ? 'Hardy (protect)' : 'Winter hardy'}
                variant={item.hardiness.borderline ? 'warn' : 'ok'}
              />
            )}
          </View>

          {/* Row 3: size */}
          <Text
            style={[
              typography.caption,
              { color: colors.textSecondary, marginTop: spacing.ms },
            ]}
          >
            {describeSize(item.size)}
          </Text>

          {/* Row 4: what would raise certainty (identify only) */}
          {!!item.disambiguation && (
            <View
              style={[
                styles.hintRow,
                {
                  backgroundColor: colors.primarySoft,
                  borderRadius: radii.lg,
                  padding: spacing.sm,
                  marginTop: spacing.ms,
                  gap: spacing.xs,
                },
              ]}
            >
              <Icon name="info" size={16} color={colors.primary} />
              <Text
                style={[typography.caption, { color: colors.text, flex: 1 }]}
              >
                {item.disambiguation}
              </Text>
            </View>
          )}

          {/* Row 5: CTA */}
          <View style={[styles.footer, { marginTop: spacing.ms }]}>
            <Button
              variant="primary"
              size="sm"
              label="Add to plan"
              icon="plus"
              onPress={() => handleSelectCandidate(item)}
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
        ) : candidates.length > 0 ? (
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

  /**
   * An empty list with an outcome is a *successful* answer, not a
   * failure: the model saying "I need a clearer photo" is more useful
   * than five wrong guesses, and `guidance` says exactly what would help.
   */
  const renderEmpty = () => (
    <View style={styles.centered}>
      <Icon
        name={isEmptyResult ? 'info' : 'plant'}
        size={48}
        color={colors.textMuted}
      />
      <Text
        style={[
          typography.body,
          {
            color: colors.textSecondary,
            textAlign: 'center',
            marginTop: spacing.md,
          },
        ]}
      >
        {guidance ?? 'No suggestions found. Try adding more detail.'}
      </Text>
      {isEmptyResult && (
        <View style={{ marginTop: spacing.lg }}>
          <Button
            variant="secondary"
            label="Try another photo"
            icon="camera"
            onPress={() => navigation.goBack()}
          />
        </View>
      )}
    </View>
  );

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
        data={candidates}
        keyExtractor={(item, index) => `${item.identity.botanicalName}-${index}`}
        renderItem={renderCandidateCard}
        contentContainerStyle={{
          paddingHorizontal: spacing.md,
          paddingTop: spacing.md,
          paddingBottom: spacing.lg,
        }}
        ListEmptyComponent={renderEmpty()}
        ListFooterComponent={renderFooter()}
        showsVerticalScrollIndicator={false}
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
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
  },
  hintRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  loadMoreButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
});
