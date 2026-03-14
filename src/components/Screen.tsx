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
  /** Content rendered in a sticky bottom slot (e.g. a primary CTA button) */
  bottomAction?: React.ReactNode;
  /** Override default screen padding */
  padding?: number;
  /** Additional style applied to the outer container */
  style?: StyleProp<ViewStyle>;
}

export const Screen: React.FC<ScreenProps> = ({
  children,
  scroll = false,
  bottomAction,
  padding,
  style,
}) => {
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();

  const containerStyle: ViewStyle = {
    flex: 1,
    backgroundColor: colors.bg,
    paddingTop: insets.top,
  };

  const contentPadding = padding ?? spacing.screenPadding;

  const contentStyle: ViewStyle = {
    flex: 1,
    paddingHorizontal: contentPadding,
  };

  const content = scroll ? (
    <ScrollView
      style={contentStyle}
      contentContainerStyle={{ paddingBottom: spacing.xxl }}
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  ) : (
    <View style={contentStyle}>{children}</View>
  );

  return (
    <View style={[containerStyle, style]}>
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

