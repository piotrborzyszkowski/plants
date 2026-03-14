import React from 'react';
import { View, Text } from 'react-native';
import { useTheme } from '../theme';
import { Screen, Card, Button } from '../components';
import type { MainTabScreenProps } from '../navigation/types';

type Props = MainTabScreenProps<'Home'>;

export const HomeScreen: React.FC<Props> = ({ navigation }) => {
  const { colors, typography, spacing } = useTheme();

  return (
    <Screen>
      <View style={{ paddingTop: spacing.xl }}>
        <Text style={[typography.h1, { color: colors.text, marginBottom: spacing.sm }]}>
          🌿 Alpha1
        </Text>
        <Text style={[typography.body, { color: colors.textSecondary, marginBottom: spacing.xl }]}>
          Your local plant companion
        </Text>

        <Card
          onPress={() => navigation.navigate('PlantDetail', {})}
          style={{ marginBottom: spacing.md }}
        >
          <Text style={[typography.h3, { color: colors.primary }]}>📸 Capture & Identify</Text>
          <Text style={[typography.bodySmall, { color: colors.textSecondary, marginTop: spacing.xs }]}>
            Take a photo to identify a plant (coming soon)
          </Text>
        </Card>

        <Card
          onPress={() => navigation.navigate('AddPlant')}
          style={{ marginBottom: spacing.md }}
        >
          <Text style={[typography.h3, { color: colors.primary }]}>➕ Add Plant</Text>
          <Text style={[typography.bodySmall, { color: colors.textSecondary, marginTop: spacing.xs }]}>
            Manually add a plant to your collection
          </Text>
        </Card>

        <Card
          onPress={() => navigation.navigate('Analysis', {})}
          style={{ marginBottom: spacing.md }}
        >
          <Text style={[typography.h3, { color: colors.primary }]}>🔬 Analysis</Text>
          <Text style={[typography.bodySmall, { color: colors.textSecondary, marginTop: spacing.xs }]}>
            View plant health analysis (coming soon)
          </Text>
        </Card>

        <View style={{ marginTop: spacing.md }}>
          <Button
            variant="text"
            label="🎨 Component Showcase"
            onPress={() => navigation.navigate('ComponentShowcase')}
          />
        </View>
      </View>
    </Screen>
  );
};

