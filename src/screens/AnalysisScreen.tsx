import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../theme';
import type { RootStackScreenProps } from '../navigation/types';

type Props = RootStackScreenProps<'Analysis'>;

export const AnalysisScreen: React.FC<Props> = ({ route }) => {
  const { colors, typography, spacing, radii } = useTheme();
  const plantId = route.params?.plantId ?? 'unknown';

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
          🔬 Analysis
        </Text>
        <Text
          style={[
            typography.body,
            { color: colors.textSecondary, textAlign: 'center', marginTop: spacing.sm },
          ]}
        >
          Plant ID: {plantId}
        </Text>
        <Text
          style={[
            typography.caption,
            { color: colors.textSecondary, textAlign: 'center', marginTop: spacing.lg },
          ]}
        >
          Local-only plant health analysis will appear here.{'\n'}
          No backend or AI calls — Alpha1 local mode.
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

