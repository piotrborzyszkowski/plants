import React, { useState, useCallback } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { useTheme } from '../theme';
import { Screen, AppBar, Card, Button, Chip, Icon, PlantDescriptionInput } from '../components';
import { useCameraPermission } from '../hooks';
import type { MainTabScreenProps } from '../navigation/types';

type Props = MainTabScreenProps<'Home'>;

export const HomeScreen: React.FC<Props> = ({ navigation }) => {
  const { colors, typography, spacing, radii, shadows } = useTheme();
  const { status: cameraStatus, requestPermission, grantForDemo } = useCameraPermission();

  const [description, setDescription] = useState('');
  const [error, setError] = useState('');

  const handleSearch = useCallback(() => {
    const trimmed = description.trim();
    if (!trimmed) {
      setError("Please describe what you're looking for before searching.");
      return;
    }
    setError('');

    navigation.navigate('AddPlant', {
      status: 'PLANNED',
      captureData: {
        mode: 'want',
        photo: null,
        audioNote: null,
        textNote: trimmed,
      },
    });
  }, [description, navigation]);

  const handleHavePlant = () => {
    if (cameraStatus === 'denied') {
      requestPermission();
      return;
    }
    if (cameraStatus === 'undetermined') {
      grantForDemo();
    }
    navigation.navigate('Home', { mode: 'have' });
  };

  const handleMyPlants = () => {
    navigation.navigate('MainTabs', { screen: 'MyPlants' });
  };

  const handleAreas = () => {
    navigation.navigate('AreaDetail', {});
  };

  return (
    <Screen scroll>
      <AppBar title="Plantera" />

      {/* Primary focal element — suggest-plant input */}
      <View style={{ marginTop: spacing.lg, marginBottom: spacing.md }}>
        <PlantDescriptionInput
          value={description}
          onChangeText={(text) => {
            setDescription(text);
            if (error) setError('');
          }}
          error={error}
        />

        <View style={{ marginTop: spacing.md, alignItems: 'center' }}>
          <Button
            variant="primary"
            label="Find plants"
            icon="search"
            onPress={handleSearch}
          />
        </View>
      </View>

      {/* Shortcuts / tiles below the input */}
      <Text
        style={[
          typography.bodySmall,
          {
            color: colors.textSecondary,
            marginBottom: spacing.sm,
          },
        ]}
      >
        Quick access
      </Text>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={[
          styles.shortcutsRow,
          { gap: spacing.sm },
        ]}
      >
        <Chip
          label="I have a plant"
          icon="camera"
          variant="default"
          onPress={handleHavePlant}
        />
        <Chip
          label="My plants"
          icon="plant"
          variant="primary"
          onPress={handleMyPlants}
        />
        <Chip
          label="Areas"
          icon="area"
          variant="default"
          onPress={handleAreas}
        />
      </ScrollView>
    </Screen>
  );
};

const styles = StyleSheet.create({
  shortcutsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
  },
});
