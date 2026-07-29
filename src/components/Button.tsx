import React from 'react';
import {
  TouchableOpacity,
  Text,
  StyleSheet,
  ViewStyle,
  TextStyle,
  View,
} from 'react-native';
import { useTheme } from '../theme';
import { Icon, IconName } from './Icon';

type ButtonVariant = 'primary' | 'secondary' | 'text' | 'icon';
type ButtonSize = 'sm' | 'md';

interface ButtonProps {
  /** Visual style variant */
  variant?: ButtonVariant;
  /** Button label (not used for 'icon' variant) */
  label?: string;
  /** Icon name to show (required for 'icon' variant, optional for others) */
  icon?: IconName;
  /** Press handler */
  onPress?: () => void;
  /** Disable interaction and dim appearance */
  disabled?: boolean;
  /** Size */
  size?: ButtonSize;
  /** Accessibility label override */
  accessibilityLabel?: string;
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  label,
  icon,
  onPress,
  disabled = false,
  size = 'md',
  accessibilityLabel,
}) => {
  const { colors, typography, spacing, radii } = useTheme();

  // ── Size tokens ──
  const isSm = size === 'sm';
  const textStyle = isSm ? typography.buttonSmall : typography.button;
  const verticalPad = isSm ? spacing.sm : spacing.ms;
  const horizontalPad = isSm ? spacing.md : spacing.lg;

  // ── Variant styles ──
  const variantStyles: Record<ButtonVariant, { container: ViewStyle; text: TextStyle }> = {
    primary: {
      container: {
        backgroundColor: disabled ? colors.disabledBg : colors.primary,
        borderRadius: radii.pill,
        paddingVertical: verticalPad,
        paddingHorizontal: horizontalPad,
      },
      text: {
        ...textStyle,
        color: disabled ? colors.disabled : colors.textOnPrimary,
      },
    },
    secondary: {
      container: {
        backgroundColor: 'transparent',
        borderWidth: 1.5,
        borderColor: disabled ? colors.disabled : colors.primary,
        borderRadius: radii.pill,
        paddingVertical: verticalPad,
        paddingHorizontal: horizontalPad,
      },
      text: {
        ...textStyle,
        color: disabled ? colors.disabled : colors.primary,
      },
    },
    text: {
      container: {
        backgroundColor: 'transparent',
        paddingVertical: verticalPad,
        paddingHorizontal: spacing.sm,
      },
      text: {
        ...textStyle,
        color: disabled ? colors.disabled : colors.primary,
      },
    },
    icon: {
      container: {
        backgroundColor: disabled ? colors.disabledBg : colors.primarySoft,
        borderRadius: radii.full,
        width: isSm ? 40 : 48,
        height: isSm ? 40 : 48,
        justifyContent: 'center',
        alignItems: 'center',
      },
      text: {}, // Not used for icon variant
    },
  };

  const vs = variantStyles[variant];

  if (variant === 'icon') {
    return (
      <TouchableOpacity
        style={vs.container}
        onPress={onPress}
        disabled={disabled}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? icon}
      >
        {icon && (
          <Icon
            name={icon}
            size={isSm ? 20 : 24}
            color={disabled ? colors.disabled : colors.primary}
          />
        )}
      </TouchableOpacity>
    );
  }

  return (
    <TouchableOpacity
      style={[styles.base, vs.container]}
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
    >
      <View style={styles.content}>
        {icon && (
          <View style={{ marginRight: spacing.sm }}>
            <Icon
              name={icon}
              size={isSm ? 16 : 20}
              color={vs.text.color as string}
            />
          </View>
        )}
        {!!label && <Text style={vs.text}>{label}</Text>}
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
});

