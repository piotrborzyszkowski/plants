import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { useAuth } from '../data/AuthContext';
import type { RootStackScreenProps } from '../navigation/types';

type Props = RootStackScreenProps<'Login'>;

export const LoginScreen: React.FC<Props> = ({ navigation }) => {
  const { colors, typography, spacing, radii, shadows } = useTheme();
  const insets = useSafeAreaInsets();
  const { signIn } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSignIn = useCallback(async () => {
    const trimEmail = email.trim().toLowerCase();
    if (!trimEmail || !password) {
      setError('Please enter your email and password.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      await signIn(trimEmail, password);
      // Navigation will happen automatically via the auth guard in RootNavigator
    } catch (err: any) {
      setError(err.message ?? 'Sign in failed. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [email, password, signIn]);

  const handleGoToRegister = useCallback(() => {
    navigation.navigate('Register');
  }, [navigation]);

  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: colors.bg }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + spacing.xxl,
            paddingBottom: insets.bottom + spacing.xxl,
            paddingHorizontal: spacing.screenPadding,
          },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <Text style={[typography.h1, { color: colors.text, marginBottom: spacing.xs }]}>
          Welcome back
        </Text>
        <Text style={[typography.body, { color: colors.textSecondary, marginBottom: spacing.xl }]}>
          Sign in to sync your plants across devices.
        </Text>

        {/* Email */}
        <Text style={[typography.bodySmall, { color: colors.text, fontWeight: '600', marginBottom: spacing.xs }]}>
          Email
        </Text>
        <TextInput
          style={[styles.input, {
            backgroundColor: colors.surface,
            borderColor: colors.border,
            borderRadius: radii.lg,
            color: colors.text,
            ...typography.body,
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.sm,
            marginBottom: spacing.md,
          }]}
          placeholder="you@example.com"
          placeholderTextColor={colors.textMuted}
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          textContentType="emailAddress"
        />

        {/* Password */}
        <Text style={[typography.bodySmall, { color: colors.text, fontWeight: '600', marginBottom: spacing.xs }]}>
          Password
        </Text>
        <TextInput
          style={[styles.input, {
            backgroundColor: colors.surface,
            borderColor: colors.border,
            borderRadius: radii.lg,
            color: colors.text,
            ...typography.body,
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.sm,
            marginBottom: spacing.lg,
          }]}
          placeholder="••••••••"
          placeholderTextColor={colors.textMuted}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          textContentType="password"
          returnKeyType="go"
          onSubmitEditing={handleSignIn}
        />

        {/* Error */}
        {error && (
          <Text style={[typography.bodySmall, { color: colors.statusError, marginBottom: spacing.md, textAlign: 'center' }]}>
            {error}
          </Text>
        )}

        {/* Sign in button */}
        <TouchableOpacity
          onPress={handleSignIn}
          disabled={loading}
          activeOpacity={0.8}
          style={[
            styles.primaryButton,
            {
              backgroundColor: loading ? colors.disabledBg : colors.primary,
              borderRadius: radii.pill,
              paddingVertical: spacing.ms,
              marginBottom: spacing.md,
              ...shadows.sm,
            },
          ]}
        >
          {loading ? (
            <ActivityIndicator color={colors.textOnPrimary} />
          ) : (
            <Text style={[typography.button, { color: colors.textOnPrimary }]}>Sign in</Text>
          )}
        </TouchableOpacity>

        {/* Go to register */}
        <TouchableOpacity onPress={handleGoToRegister} activeOpacity={0.7} style={styles.linkRow}>
          <Text style={[typography.bodySmall, { color: colors.textSecondary }]}>
            Don't have an account?{' '}
          </Text>
          <Text style={[typography.bodySmall, { color: colors.primary, fontWeight: '600' }]}>
            Create one
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { flexGrow: 1, justifyContent: 'center' },
  input: { borderWidth: 1, minHeight: 46 },
  primaryButton: { alignItems: 'center', justifyContent: 'center', minHeight: 48 },
  linkRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center' },
});
