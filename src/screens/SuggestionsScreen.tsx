import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
} from 'react-native';
import { useTheme } from '../theme';
import type { RootStackScreenProps } from '../navigation/types';

type Props = RootStackScreenProps<'Suggestions'>;

export const SuggestionsScreen: React.FC<Props> = ({ navigation }) => {
  const { colors, typography, spacing, radii, shadows } = useTheme();
  const [query, setQuery] = useState('');

  const handleSearch = () => {
    if (query.trim()) {
      navigation.navigate('SuggestionsResult', { query: query.trim() });
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.bg, padding: spacing.lg }]}>
      {/* Area selector */}
      <Pressable
        style={[
          styles.areaSelector,
          {
            backgroundColor: colors.surface,
            borderRadius: radii.lg,
            borderColor: colors.border,
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.md,
            ...shadows.sm,
          },
        ]}
      >
        <Text style={[typography.body, { color: colors.textSecondary }]}>⊞</Text>
        <Text style={[typography.body, { color: colors.text, flex: 1, marginLeft: spacing.sm }]}>
          Area: Any
        </Text>
        <Text style={[typography.body, { color: colors.textSecondary }]}>›</Text>
      </Pressable>

      {/* Describe what you want */}
      <Text
        style={[
          typography.body,
          { color: colors.text, marginTop: spacing.lg, marginBottom: spacing.sm },
        ]}
      >
        Describe what you want
      </Text>

      <View
        style={[
          styles.inputRow,
          {
            backgroundColor: colors.surface,
            borderRadius: radii.full,
            borderColor: colors.border,
            paddingHorizontal: spacing.md,
            ...shadows.sm,
          },
        ]}
      >
        <TextInput
          style={[typography.body, styles.input, { color: colors.text }]}
          placeholder="2m high"
          placeholderTextColor={colors.textSecondary}
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={handleSearch}
          returnKeyType="search"
        />
        <Pressable style={styles.micButton}>
          <Text style={{ fontSize: 20, color: colors.textSecondary }}>🎙</Text>
        </Pressable>
      </View>

      <Text
        style={[
          typography.caption,
          { color: colors.textSecondary, marginTop: spacing.sm, paddingHorizontal: spacing.xs },
        ]}
      >
        Use your own words. You can include details like height, type, light, difficulty and where
        it will grow.
      </Text>

      {/* Search button */}
      <Pressable
        onPress={handleSearch}
        disabled={!query.trim()}
        style={[
          styles.searchButton,
          {
            backgroundColor: query.trim() ? colors.primary : colors.border,
            borderRadius: radii.lg,
            paddingVertical: spacing.md,
            marginTop: spacing.xl,
          },
        ]}
      >
        <Text style={[typography.button, { color: colors.surface, textAlign: 'center' }]}>
          Search
        </Text>
      </Pressable>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  areaSelector: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
  },
  input: {
    flex: 1,
    paddingVertical: 12,
  },
  micButton: {
    padding: 8,
  },
  searchButton: {
    alignItems: 'center',
  },
});
