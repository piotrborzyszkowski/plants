import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { Icon } from './Icon';

interface AppBarProps {
  /** Screen title */
  title: string;
  /** Show a back chevron and call this handler */
  onBack?: () => void;
  /** Render custom content on the right side (e.g. icon buttons) */
  rightAction?: React.ReactNode;
}

/**
 * The bar owns the status bar area.
 *
 * It sits at the very top of a screen, so it — not the screen around it —
 * pays for the top inset: the title and the back chevron clear the clock
 * and the notch, and the bar's surface colour fills the strip behind
 * them. Containers must therefore *not* add `insets.top` of their own
 * above an AppBar, or the bar is pushed down by twice the inset.
 */
export const AppBar: React.FC<AppBarProps> = ({ title, onBack, rightAction }) => {
  const { colors, typography, spacing } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[
        styles.container,
        {
          paddingHorizontal: spacing.screenPadding,
          paddingTop: insets.top + spacing.ms,
          paddingBottom: spacing.ms,
          borderBottomWidth: 1,
          borderBottomColor: colors.border,
          backgroundColor: colors.surface,
        },
      ]}
    >
      {/* Left slot */}
      <View style={styles.left}>
        {onBack && (
          <TouchableOpacity
            onPress={onBack}
            style={[styles.backButton, { marginRight: spacing.sm }]}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <Icon name="back" size={28} color={colors.primary} />
          </TouchableOpacity>
        )}
      </View>

      {/* Title */}
      <Text
        style={[typography.h3, { color: colors.text, flex: 1 }]}
        numberOfLines={1}
      >
        {title}
      </Text>

      {/* Right slot */}
      <View style={styles.right}>
        {rightAction}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  left: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  right: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  backButton: {
    justifyContent: 'center',
    alignItems: 'center',
  },
});

