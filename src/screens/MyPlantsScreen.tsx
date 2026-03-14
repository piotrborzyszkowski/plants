import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, FlatList } from 'react-native';
import { useTheme } from '../theme';
import type { MainTabScreenProps } from '../navigation/types';

type Props = MainTabScreenProps<'MyPlants'>;

const PLACEHOLDER_PLANTS = [
  { id: '1', name: 'Monstera Deliciosa', area: 'Living Room' },
  { id: '2', name: 'Snake Plant', area: 'Bedroom' },
  { id: '3', name: 'Pothos', area: 'Kitchen' },
];

export const MyPlantsScreen: React.FC<Props> = ({ navigation }) => {
  const { colors, typography, spacing, radii, shadows } = useTheme();

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <Text style={[typography.h1, { color: colors.text, marginBottom: spacing.sm }]}>
        🪴 My Plants
      </Text>
      <Text
        style={[
          typography.bodySmall,
          { color: colors.textSecondary, marginBottom: spacing.lg },
        ]}
      >
        {PLACEHOLDER_PLANTS.length} plants • Tabs coming soon
      </Text>

      <FlatList
        data={PLACEHOLDER_PLANTS}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ paddingBottom: spacing.xxl }}
        renderItem={({ item }) => (
          <TouchableOpacity
            style={[
              styles.plantCard,
              {
                backgroundColor: colors.surface,
                borderRadius: radii.lg,
                padding: spacing.md,
                marginBottom: spacing.sm,
                borderColor: colors.border,
                ...shadows.sm,
              },
            ]}
            onPress={() => navigation.navigate('PlantDetail', { plantId: item.id })}
          >
            <Text style={[typography.h3, { color: colors.text }]}>{item.name}</Text>
            <Text style={[typography.caption, { color: colors.textSecondary, marginTop: spacing.xs }]}>
              📍 {item.area}
            </Text>
          </TouchableOpacity>
        )}
      />

      <TouchableOpacity
        style={[
          styles.areaButton,
          {
            backgroundColor: colors.primaryLight,
            borderRadius: radii.lg,
            padding: spacing.md,
          },
        ]}
        onPress={() => navigation.navigate('AreaDetail', { areaId: 'living-room' })}
      >
        <Text style={[typography.button, { color: colors.primary, textAlign: 'center' }]}>
          View Areas →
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
  plantCard: {
    borderWidth: 1,
  },
  areaButton: {
    marginBottom: 32,
  },
});

