import React, { useState } from 'react';
import { View, Text, FlatList } from 'react-native';
import { useTheme } from '../theme';
import { Screen, Card, Chip, Tabs, Button } from '../components';
import type { MainTabScreenProps } from '../navigation/types';

type Props = MainTabScreenProps<'MyPlants'>;

const PLACEHOLDER_PLANTS = [
  { id: '1', name: 'Monstera Deliciosa', area: 'Living Room', health: 'ok' as const },
  { id: '2', name: 'Snake Plant', area: 'Bedroom', health: 'ok' as const },
  { id: '3', name: 'Pothos', area: 'Kitchen', health: 'warn' as const },
];

export const MyPlantsScreen: React.FC<Props> = ({ navigation }) => {
  const { colors, typography, spacing } = useTheme();
  const [activeTab, setActiveTab] = useState('plants');

  return (
    <Screen>
      <View style={{ paddingTop: spacing.xl }}>
        <Text style={[typography.h1, { color: colors.text, marginBottom: spacing.sm }]}>
          🪴 My Plants
        </Text>
        <Text
          style={[
            typography.bodySmall,
            { color: colors.textSecondary, marginBottom: spacing.lg },
          ]}
        >
          {PLACEHOLDER_PLANTS.length} plants
        </Text>

        <Tabs
          tabs={[
            { key: 'plants', label: 'Plants' },
            { key: 'areas', label: 'Areas' },
          ]}
          activeKey={activeTab}
          onChange={setActiveTab}
        />

        <View style={{ height: spacing.lg }} />

        <FlatList
          data={PLACEHOLDER_PLANTS}
          keyExtractor={(item) => item.id}
          scrollEnabled={false}
          renderItem={({ item }) => (
            <Card
              onPress={() => navigation.navigate('PlantDetail', { plantId: item.id })}
              style={{ marginBottom: spacing.sm }}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={[typography.h3, { color: colors.text }]}>{item.name}</Text>
                <Chip
                  label={item.health === 'ok' ? 'Healthy' : 'Attention'}
                  variant={item.health}
                  icon={item.health === 'ok' ? 'leaf' : 'alert'}
                />
              </View>
              <Text style={[typography.caption, { color: colors.textSecondary, marginTop: spacing.xs }]}>
                📍 {item.area}
              </Text>
            </Card>
          )}
        />

        <View style={{ marginTop: spacing.md }}>
          <Button
            variant="secondary"
            label="View Areas →"
            onPress={() => navigation.navigate('AreaDetail', { areaId: 'living-room' })}
          />
        </View>
      </View>
    </Screen>
  );
};

