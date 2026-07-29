import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../theme';
import type { CandidateBand } from '../api';

interface MatchBadgeProps {
  band: CandidateBand;
}

/**
 * The score chip.
 *
 * Bands come from the server, derived there from the score, so a label
 * can never contradict its number — the client no longer bands anything
 * itself. Which vocabulary applies depends on the endpoint: identify
 * answers "how sure am I this IS your plant?", suggest answers "how well
 * does this suit your spot?". Different questions, different words.
 */
type CertaintyBand = Extract<CandidateBand, { kind: 'certainty' }>['band'];
type MatchBand = Extract<CandidateBand, { kind: 'match' }>['band'];

const CERTAINTY_LABEL: Record<CertaintyBand, string> = {
  very_high: 'Very confident',
  high: 'Confident',
  medium: 'Possible',
};

const MATCH_LABEL: Record<MatchBand, string> = {
  excellent: 'Excellent match',
  good: 'Good match',
  fair: 'Fair match',
};

/** Visual weight tracks confidence. */
const TONE = {
  strong: { bg: '#2E7D32', text: '#FFFFFF', dot: '#66BB6A' },
  medium: { bg: '#FFA726', text: '#3E2723', dot: '#FFB74D' },
  weak: { bg: '#E0E0E0', text: '#424242', dot: '#9E9E9E' },
} as const;

function toneFor(band: CandidateBand): (typeof TONE)[keyof typeof TONE] {
  if (band.kind === 'certainty') {
    if (band.band === 'very_high') return TONE.strong;
    return band.band === 'high' ? TONE.medium : TONE.weak;
  }
  if (band.band === 'excellent') return TONE.strong;
  return band.band === 'good' ? TONE.medium : TONE.weak;
}

function labelFor(band: CandidateBand): string {
  return band.kind === 'certainty' ? CERTAINTY_LABEL[band.band] : MATCH_LABEL[band.band];
}

export const MatchBadge: React.FC<MatchBadgeProps> = ({ band }) => {
  const { typography, spacing, radii } = useTheme();
  const tone = toneFor(band);
  const label = labelFor(band);

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: tone.bg,
          borderRadius: radii.pill,
          paddingVertical: spacing.xs,
          paddingHorizontal: spacing.ms,
        },
      ]}
      accessibilityLabel={`${label}, score ${band.score} out of 100`}
    >
      <View style={[styles.dot, { backgroundColor: tone.dot }]} />
      <Text
        style={[
          typography.caption,
          { color: tone.text, fontWeight: '600', marginLeft: spacing.xs },
        ]}
      >
        {label}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
});
