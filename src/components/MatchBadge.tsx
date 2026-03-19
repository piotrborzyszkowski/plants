import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../theme';
import type { MatchQuality } from '../services';

interface MatchBadgeProps {
  quality: MatchQuality;
}

const VARIANT_COLORS: Record<MatchQuality, { bg: string; text: string; dot: string }> = {
  Perfect: { bg: '#2E7D32', text: '#FFFFFF', dot: '#66BB6A' },
  Good: { bg: '#FFA726', text: '#3E2723', dot: '#FFB74D' },
  OK: { bg: '#E0E0E0', text: '#424242', dot: '#9E9E9E' },
};

export const MatchBadge: React.FC<MatchBadgeProps> = ({ quality }) => {
  const { typography, spacing, radii } = useTheme();
  const v = VARIANT_COLORS[quality];

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: v.bg,
          borderRadius: radii.pill,
          paddingVertical: spacing.xs,
          paddingHorizontal: spacing.ms,
        },
      ]}
      accessibilityLabel={`Match: ${quality}`}
    >
      <View style={[styles.dot, { backgroundColor: v.dot }]} />
      <Text
        style={[
          typography.caption,
          { color: v.text, fontWeight: '600', marginLeft: spacing.xs },
        ]}
      >
        Match: {quality}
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
