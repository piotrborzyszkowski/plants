import React from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { useTheme } from '../theme';
import { Screen, AppBar, Card, Button, Chip, Icon } from '../components';
import type { MainTabScreenProps } from '../navigation/types';

type Props = MainTabScreenProps<'Home'>;

export const HomeScreen: React.FC<Props> = ({ navigation }) => {
  const { colors, typography, spacing, radii, shadows } = useTheme();

  // ── Navigation handlers ──

  const handleHavePlant = () => {
    navigation.navigate('Camera', { mode: 'have' });
  };

  const handleWantPlant = () => {
    navigation.navigate('Camera', { mode: 'want' });
  };

  const handleMyPlants = () => {
    navigation.navigate('MainTabs', { screen: 'MyPlants' });
  };

  const handleAreas = () => {
    navigation.navigate('AreaDetail', {});
  };

  const handleSettings = () => {
    // Settings screen not yet implemented — placeholder
  };

  // ── Hero card content ──

  const renderHeroContent = () => (
    <View style={styles.heroContent}>
      <View
        style={[
          styles.cameraIconContainer,
          {
            backgroundColor: colors.primarySoft,
            borderRadius: radii.lg,
            padding: spacing.lg,
            marginBottom: spacing.md,
          },
        ]}
      >
        <Icon name="camera" size={56} color={colors.primary} />
      </View>

      <Text
        style={[
          typography.h3,
          { color: colors.text, textAlign: 'center', marginBottom: spacing.lg },
        ]}
      >
        What are we looking at?
      </Text>

      <View style={styles.ctaRow}>
        <Button
          variant="primary"
          label="I have a plant here"
          icon="plant"
          onPress={handleHavePlant}
        />
      </View>

      <View style={[styles.ctaRow, { marginTop: spacing.ms }]}>
        <Button
          variant="secondary"
          label="I want a plant here"
          icon="search"
          onPress={handleWantPlant}
        />
      </View>
    </View>
  );

  return (
    <Screen scroll>
      {/* ── Header ── */}
      <AppBar
        title="Plantera"
        rightAction={
          <Button
            variant="icon"
            icon="settings"
            size="sm"
            onPress={handleSettings}
            accessibilityLabel="Settings"
          />
        }
      />

      {/* ── Hero capture card ── */}
      <Card
        padding={spacing.xl}
        style={[
          styles.heroCard,
          {
            marginTop: spacing.lg,
            marginBottom: spacing.lg,
            ...shadows.md,
          },
        ]}
      >
        {renderHeroContent()}
      </Card>

      {/* ── Shortcuts row ── */}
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
        <Chip
          label="Add plant"
          icon="plus"
          variant="default"
          onPress={() => navigation.navigate('AddPlant')}
        />
      </ScrollView>
    </Screen>
  );
};

const styles = StyleSheet.create({
  heroCard: {
    alignItems: 'center',
  },
  heroContent: {
    width: '100%',
    alignItems: 'center',
  },
  cameraIconContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaRow: {
    width: '100%',
    alignItems: 'center',
  },
  shortcutsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
  },
});
