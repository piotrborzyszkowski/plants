import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../theme';
import type { RootStackScreenProps } from '../navigation/types';

type Props = RootStackScreenProps<'SuggestionsResult'>;

export const SuggestionsResultScreen: React.FC<Props> = ({ route }) => {
  const { colors, typography, spacing, radii } = useTheme();
  const { query, areaId } = route.params;

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <View
        style={[
          styles.placeholder,
          {
            backgroundColor: colors.primaryLight,
            borderRadius: radii.xl,
            padding: spacing.xl,
          },
        ]}
      >
        <Text style={[typography.h2, { color: colors.text, textAlign: 'center' }]}>
          Suggestions Results
        </Text>
        <Text
          style={[
            typography.body,
            { color: colors.textSecondary, textAlign: 'center', marginTop: spacing.lg },
          ]}
        >
          Showing results for: "{query}"
        </Text>
        {areaId && (
          <Text
            style={[
              typography.caption,
              { color: colors.textSecondary, textAlign: 'center', marginTop: spacing.sm },
            ]}
          >
            Area: {areaId}
          </Text>
        )}
        <Text
          style={[
            typography.caption,
            { color: colors.textSecondary, textAlign: 'center', marginTop: spacing.lg },
          ]}
        >
          Plant suggestion results will be displayed here.
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  placeholder: {
    alignItems: 'center',
  },
});
