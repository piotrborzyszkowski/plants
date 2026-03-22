import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useTheme } from '../theme';
import type { MainTabScreenProps } from '../navigation/types';

type Props = MainTabScreenProps<'Home'>;

export const HomeScreen: React.FC<Props> = ({ navigation }) => {
  const { colors, typography, spacing, radii } = useTheme();

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <Text style={[typography.h1, { color: colors.text, marginBottom: spacing.sm }]}>
        🌿 Alpha1
      </Text>
      <Text style={[typography.body, { color: colors.textSecondary, marginBottom: spacing.xl }]}>
        Your local plant companion
      </Text>

      <TouchableOpacity
        style={[
          styles.card,
          {
            backgroundColor: colors.surface,
            borderRadius: radii.lg,
            padding: spacing.lg,
            marginBottom: spacing.md,
          },
        ]}
        onPress={() => navigation.navigate('PlantDetail', {})}
      >
        <Text style={[typography.h3, { color: colors.primary }]}>📸 Capture &amp; Identify</Text>
        <Text style={[typography.bodySmall, { color: colors.textSecondary, marginTop: spacing.xs }]}>
          Take a photo to identify a plant (coming soon)
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={[
          styles.card,
          {
            backgroundColor: colors.surface,
            borderRadius: radii.lg,
            padding: spacing.lg,
            marginBottom: spacing.md,
          },
        ]}
        onPress={() => navigation.navigate('AddPlant')}
      >
        <Text style={[typography.h3, { color: colors.primary }]}>➕ Add Plant</Text>
        <Text style={[typography.bodySmall, { color: colors.textSecondary, marginTop: spacing.xs }]}>
          Manually add a plant to your collection
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={[
          styles.card,
          {
            backgroundColor: colors.surface,
            borderRadius: radii.lg,
            padding: spacing.lg,
          },
        ]}
        onPress={() => navigation.navigate('Analysis', {})}
      >
        <Text style={[typography.h3, { color: colors.primary }]}>🔬 Analysis</Text>
        <Text style={[typography.bodySmall, { color: colors.textSecondary, marginTop: spacing.xs }]}>
          View plant health analysis (coming soon)
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={[
          styles.card,
          {
            backgroundColor: colors.surface,
            borderRadius: radii.lg,
            padding: spacing.lg,
            marginTop: spacing.md,
          },
        ]}
        onPress={() => navigation.navigate('Suggestions')}
      >
        <Text style={[typography.h3, { color: colors.primary }]}>💡 Suggestions</Text>
        <Text style={[typography.bodySmall, { color: colors.textSecondary, marginTop: spacing.xs }]}>
          Describe what you want and get plant suggestions
        </Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 60,
  },
  card: {
    borderWidth: 1,
    borderColor: '#DCE4D8',
  },
});

