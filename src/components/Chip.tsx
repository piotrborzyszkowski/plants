import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ViewStyle, TextStyle } from 'react-native';
import { useTheme } from '../theme';
import { Icon, IconName } from './Icon';

type ChipVariant =
  | 'default'
  | 'primary'
  | 'ok'
  | 'warn'
  | 'error'
  | 'planned'
  | 'existing';

interface ChipProps {
  /** Chip label text */
  label: string;
  /** Color / status variant */
  variant?: ChipVariant;
  /** Optional leading icon */
  icon?: IconName;
  /** Make the chip tappable */
  onPress?: () => void;
  /** Whether this chip is currently selected (active) */
  selected?: boolean;
}

export const Chip: React.FC<ChipProps> = ({
  label,
  variant = 'default',
  icon,
  onPress,
  selected = false,
}) => {
  const { colors, typography, spacing, radii } = useTheme();

  // ── Variant color mappings ──
  type VariantStyle = { bg: string; text: string; border: string };

  const variants: Record<ChipVariant, VariantStyle> = {
    default: {
      bg: selected ? colors.primarySoft : colors.surfaceVariant,
      text: selected ? colors.primary : colors.textSecondary,
      border: selected ? colors.primary : colors.border,
    },
    primary: {
      bg: colors.primarySoft,
      text: colors.primary,
      border: colors.primarySoft,
    },
    ok: {
      bg: colors.statusOkSoft,
      text: colors.statusOk,
      border: colors.statusOkSoft,
    },
    warn: {
      bg: colors.statusWarnSoft,
      text: colors.statusWarn,
      border: colors.statusWarnSoft,
    },
    error: {
      bg: colors.statusErrorSoft,
      text: colors.statusError,
      border: colors.statusErrorSoft,
    },
    planned: {
      bg: selected ? colors.primarySoft : colors.surfaceVariant,
      text: selected ? colors.primary : colors.textSecondary,
      border: selected ? colors.primary : colors.border,
    },
    existing: {
      bg: selected ? colors.primarySoft : colors.surfaceVariant,
      text: selected ? colors.primary : colors.textSecondary,
      border: selected ? colors.primary : colors.border,
    },
  };

  const v = variants[variant];

  const containerStyle: ViewStyle = {
    backgroundColor: v.bg,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: v.border,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.ms,
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    // A chip is as wide as its label. Without this it is a shrinkable
    // item in whatever row holds it, and a wrapping row would rather
    // squeeze the last chip on a line — clipping the label mid-word —
    // than push it onto the next one.
    flexShrink: 0,
  };

  const textStyle: TextStyle = {
    ...typography.caption,
    color: v.text,
    fontWeight: '500',
    // Same reason, one level down: the label must keep the width it was
    // measured at rather than be compressed to fit the pill.
    flexShrink: 0,
  };

  const content = (
    <>
      {icon && (
        <View style={{ marginRight: spacing.xs }}>
          <Icon name={icon} size={14} color={v.text} />
        </View>
      )}
      <Text style={textStyle}>{label}</Text>
    </>
  );

  if (onPress) {
    return (
      <TouchableOpacity
        style={containerStyle}
        onPress={onPress}
        activeOpacity={0.7}
        accessibilityRole="button"
      >
        {content}
      </TouchableOpacity>
    );
  }

  return <View style={containerStyle}>{content}</View>;
};
