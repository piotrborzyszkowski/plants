import React from 'react';
import {
  View,
  ScrollView,
  StyleSheet,
  ViewStyle,
  StyleProp,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';

interface ScreenProps {
  children: React.ReactNode;
  /** Enable vertical scrolling (default: false) */
  scroll?: boolean;
  /**
   * A top bar (normally an `<AppBar>`) pinned above the content — outside
   * the scroll area, and outside the screen padding so it can span the
   * full width. It clears the status bar itself.
   */
  header?: React.ReactNode;
  /** Content rendered in a sticky bottom slot (e.g. a primary CTA button) */
  bottomAction?: React.ReactNode;
  /** Override default screen padding */
  padding?: number;
  /**
   * Pad the top by the status bar inset. Needed only by screens with no
   * top bar of their own: an `<AppBar>` — whether passed as `header` or
   * rendered as a child — already clears the status bar, and padding here
   * as well would push it down by twice the inset.
   */
  statusBarInset?: boolean;
  /** Additional style applied to the outer container */
  style?: StyleProp<ViewStyle>;
}

export const Screen: React.FC<ScreenProps> = ({
  children,
  scroll = false,
  header,
  bottomAction,
  padding,
  statusBarInset = false,
  style,
}) => {
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();

  const containerStyle: ViewStyle = {
    flex: 1,
    backgroundColor: colors.bg,
    paddingTop: statusBarInset ? insets.top : 0,
  };

  const contentPadding = padding ?? spacing.screenPadding;

  const content = scroll ? (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{
        paddingHorizontal: contentPadding,
        paddingBottom: spacing.xxl,
      }}
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  ) : (
    <View style={{ flex: 1 }}>{children}</View>
  );

  return (
    <View style={[containerStyle, style]}>
      {header}
      {content}
      {bottomAction && (
        <View
          style={[
            styles.bottomAction,
            {
              paddingHorizontal: contentPadding,
              paddingBottom: Math.max(insets.bottom, spacing.md),
              paddingTop: spacing.sm,
              backgroundColor: colors.bg,
              borderTopWidth: 1,
              borderTopColor: colors.border,
            },
          ]}
        >
          {bottomAction}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  bottomAction: {
    width: '100%',
  },
});
