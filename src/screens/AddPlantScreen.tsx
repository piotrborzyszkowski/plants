import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../theme';
import type { RootStackScreenProps } from '../navigation/types';

type Props = RootStackScreenProps<'AddPlant'>;

export const AddPlantScreen: React.FC<Props> = () => {
  const { colors, typography, spacing, radii } = useTheme();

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
          ➕ Add Plant
        </Text>
        <Text
          style={[
            typography.caption,
            { color: colors.textSecondary, textAlign: 'center', marginTop: spacing.lg },
          ]}
        >
          Form to manually add a new plant will be built here.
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

