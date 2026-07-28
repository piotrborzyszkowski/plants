import React, { useMemo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../theme';
import { Card } from './Card';
import { Button } from './Button';
import { Icon } from './Icon';
import { buildCareSections, buildSeasonStrip } from '../services/careSections';
import type { CareLine, CareSection } from '../services/careSections';
import type { CareOverrides, PlantCareSnapshot } from '../models';

/**
 * The structured care profile stored on a plant.
 *
 * Everything here is display of data decided elsewhere
 * (`services/careSections`) — which sections exist, and which lines
 * count as warnings, is judgement that belongs in a testable module
 * rather than in JSX.
 */
interface Props {
  snapshot: PlantCareSnapshot;
  /** Rainfall only substitutes for watering outdoors. */
  outdoors: boolean;
  /** Drives the establishment countdown. */
  plantedAt?: string | null;
  /** The owner's own answers, which win over the profile's. */
  overrides?: CareOverrides;
  /** True when the user's conditions no longer match the snapshot's. */
  stale?: boolean;
  onRefresh?: () => void;
  refreshing?: boolean;
}

function formatMonth(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

export const PlantCareProfile: React.FC<Props> = ({
  snapshot,
  outdoors,
  plantedAt,
  overrides,
  stale = false,
  onRefresh,
  refreshing = false,
}) => {
  const { colors, typography, spacing, radii } = useTheme();

  const sections = useMemo(
    () => buildCareSections(snapshot.profile, { outdoors, plantedAt, overrides }),
    [snapshot.profile, outdoors, plantedAt, overrides],
  );
  const seasons = useMemo(() => buildSeasonStrip(snapshot.profile), [snapshot.profile]);
  const hasSeasonEvents = seasons.some((s) => s.events.length > 0);

  const renderLine = (line: CareLine, index: number) => {
    const warning = line.tone === 'warning';
    const highlight = line.tone === 'highlight';

    return (
      <View
        key={index}
        style={[
          styles.line,
          { marginTop: index === 0 ? 0 : spacing.xs },
          warning && {
            backgroundColor: colors.statusWarnSoft,
            borderRadius: radii.md,
            padding: spacing.sm,
          },
        ]}
      >
        {warning && (
          <Icon name="alert" size={16} color={colors.statusWarn} />
        )}
        <Text
          style={[
            highlight ? typography.body : typography.bodySmall,
            {
              color: warning ? colors.statusWarn : colors.text,
              fontWeight: highlight ? '600' : '400',
              flex: 1,
              marginLeft: warning ? spacing.xs : 0,
              lineHeight: 20,
            },
          ]}
        >
          {line.label ? (
            <Text style={{ color: colors.textSecondary }}>{line.label}: </Text>
          ) : null}
          {line.text}
        </Text>
      </View>
    );
  };

  const renderSection = (section: CareSection) => (
    <View key={section.key} style={{ marginTop: spacing.md }}>
      <View style={[styles.sectionHeader, { gap: spacing.sm }]}>
        <Icon name={section.icon} size={18} color={colors.primary} />
        <Text
          style={[typography.bodySmall, { color: colors.textSecondary, fontWeight: '600' }]}
        >
          {section.title}
        </Text>
      </View>
      <View style={{ marginTop: spacing.xs }}>{section.lines.map(renderLine)}</View>
    </View>
  );

  return (
    <Card style={{ marginTop: spacing.md }}>
      <Text style={[typography.h3, { color: colors.text }]}>Care & Environment</Text>

      {/* The advice was true for a particular place. Say so when that
          place has changed, rather than quietly serving stale guidance. */}
      {stale && (
        <View
          style={[
            styles.staleBanner,
            {
              backgroundColor: colors.statusWarnSoft,
              borderRadius: radii.md,
              padding: spacing.sm,
              marginTop: spacing.sm,
              gap: spacing.sm,
            },
          ]}
        >
          <Icon name="info" size={18} color={colors.statusWarn} />
          <Text
            style={[typography.bodySmall, { color: colors.statusWarn, flex: 1 }]}
          >
            Your conditions changed since this was written.
          </Text>
        </View>
      )}

      {sections.map(renderSection)}

      {hasSeasonEvents && (
        <View style={{ marginTop: spacing.md }}>
          <View style={[styles.seasonRow, { gap: spacing.xs }]}>
            {seasons.map(({ season, events }) => (
              <View
                key={season}
                style={[
                  styles.seasonCell,
                  {
                    backgroundColor: events.length
                      ? colors.primarySoft
                      : colors.surfaceVariant,
                    borderRadius: radii.md,
                    paddingVertical: spacing.sm,
                    paddingHorizontal: spacing.xs,
                  },
                ]}
              >
                <Text
                  style={[
                    typography.caption,
                    {
                      color: events.length ? colors.primary : colors.textMuted,
                      fontWeight: '600',
                    },
                  ]}
                >
                  {season.charAt(0).toUpperCase() + season.slice(1)}
                </Text>
                {events.map((event) => (
                  <Text
                    key={event}
                    style={[typography.caption, { color: colors.textSecondary }]}
                  >
                    {event}
                  </Text>
                ))}
              </View>
            ))}
          </View>
        </View>
      )}

      {/* Provenance — whose advice this is, and for where. */}
      <View
        style={[
          styles.footer,
          {
            marginTop: spacing.md,
            paddingTop: spacing.sm,
            borderTopWidth: 1,
            borderTopColor: colors.border,
            gap: spacing.sm,
          },
        ]}
      >
        <Text style={[typography.caption, { color: colors.textMuted, flex: 1 }]}>
          AI care profile · {formatMonth(snapshot.fetchedAt)}
        </Text>
        {onRefresh && (
          <Button
            variant="text"
            label={refreshing ? 'Refreshing…' : 'Refresh'}
            icon="refresh"
            onPress={onRefresh}
            disabled={refreshing}
          />
        )}
      </View>
    </Card>
  );
};

const styles = StyleSheet.create({
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  line: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  staleBanner: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  seasonRow: {
    flexDirection: 'row',
  },
  seasonCell: {
    flex: 1,
    alignItems: 'center',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
});
