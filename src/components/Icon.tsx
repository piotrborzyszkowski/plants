import React from 'react';
import { Text, StyleSheet } from 'react-native';
import { useTheme } from '../theme';

/**
 * Minimal icon mapping using unicode / emoji characters.
 *
 * This keeps Alpha1 dependency-free while providing the required icon set.
 * Can be swapped for @expo/vector-icons when the project is run in Expo.
 */
const ICON_MAP = {
  camera: '📷',
  plant: '🌱',
  area: '🏠',
  voice: '🎤',
  settings: '⚙️',
  back: '‹',
  chevronRight: '›',
  plus: '+',
  search: '🔍',
  close: '✕',
  check: '✓',
  leaf: '🍃',
  sun: '☀️',
  water: '💧',
  alert: '⚠️',
  info: 'ℹ️',
  help: '❓',
  mic: '🎤',
  play: '▶',
  pause: '⏸',
  stop: '⏹',
  delete: '🗑',
  image: '🖼',
  record: '⏺',
  arrowRight: '→',
} as const;

export type IconName = keyof typeof ICON_MAP;

interface IconProps {
  name: IconName;
  size?: number;
  color?: string;
}

export const Icon: React.FC<IconProps> = ({ name, size, color }) => {
  const { iconSizes, colors } = useTheme();
  const resolvedSize = size ?? iconSizes.lg;
  const resolvedColor = color ?? colors.text;

  // "back" and "close" are text glyphs that should match the font weight
  const isGlyph = name === 'back' || name === 'close' || name === 'plus'
    || name === 'check' || name === 'chevronRight' || name === 'play'
    || name === 'pause' || name === 'stop' || name === 'record'
    || name === 'arrowRight';

  return (
    <Text
      style={[
        styles.icon,
        {
          fontSize: resolvedSize,
          lineHeight: resolvedSize * 1.2,
          color: isGlyph ? resolvedColor : undefined,
        },
        isGlyph && { fontWeight: '600' },
      ]}
      accessibilityLabel={name}
    >
      {ICON_MAP[name]}
    </Text>
  );
};

const styles = StyleSheet.create({
  icon: {
    textAlign: 'center',
  },
});
