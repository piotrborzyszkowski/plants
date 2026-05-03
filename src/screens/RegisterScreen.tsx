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

type Props = RootStackScreenProps<'Register'>;

export const RegisterScreen: React.FC<Props> = ({ navigation }) => {
  const { colors, typography, spacing, radii, shadows } = useTheme();
  const insets = useSafeAreaInsets();
  const { signUp, confirmSignUp, pendingConfirmation, pendingEmail, signIn } = useAuth();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSignUp = useCallback(async () => {
    const trimEmail = email.trim().toLowerCase();
    const trimName = name.trim();
    if (!trimName || !trimEmail || !password) {
      setError('Please fill in all fields.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      await signUp(trimEmail, password, trimName);
      // pendingConfirmation will become true — UI switches to verify step
    } catch (err: any) {
      setError(err.message ?? 'Registration failed. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [email, password, name, signUp]);

  const handleConfirm = useCallback(async () => {
    const trimCode = code.trim();
    if (!trimCode) {
      setError('Please enter the verification code.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      await confirmSignUp(trimCode);
      // Auto sign-in after confirmation
      if (pendingEmail) {
        await signIn(pendingEmail, password);
      } else {
        navigation.navigate('Login');
      }
    } catch (err: any) {
      setError(err.message ?? 'Verification failed. Check the code and try again.');
    } finally {
      setLoading(false);
    }
  }, [code, confirmSignUp, pendingEmail, password, signIn, navigation]);

  // ── Verify step ──

  if (pendingConfirmation) {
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
          <Text style={[typography.h1, { color: colors.text, marginBottom: spacing.xs }]}>
            Verify your email
          </Text>
          <Text style={[typography.body, { color: colors.textSecondary, marginBottom: spacing.xl }]}>
            We sent a 6-digit code to {pendingEmail}. Enter it below.
          </Text>

          <Text style={[typography.bodySmall, { color: colors.text, fontWeight: '600', marginBottom: spacing.xs }]}>
            Verification code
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
              letterSpacing: 4,
              textAlign: 'center',
            }]}
            placeholder="123456"
            placeholderTextColor={colors.textMuted}
            value={code}
            onChangeText={setCode}
            keyboardType="number-pad"
            maxLength={6}
            returnKeyType="go"
            onSubmitEditing={handleConfirm}
          />

          {error && (
            <Text style={[typography.bodySmall, { color: colors.statusError, marginBottom: spacing.md, textAlign: 'center' }]}>
              {error}
            </Text>
          )}

          <TouchableOpacity
            onPress={handleConfirm}
            disabled={loading}
            activeOpacity={0.8}
            style={[
              styles.primaryButton,
              {
                backgroundColor: loading ? colors.disabledBg : colors.primary,
                borderRadius: radii.pill,
                paddingVertical: spacing.ms,
                ...shadows.sm,
              },
            ]}
          >
            {loading ? (
              <ActivityIndicator color={colors.textOnPrimary} />
            ) : (
              <Text style={[typography.button, { color: colors.textOnPrimary }]}>Verify</Text>
            )}
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    );
  }

  // ── Register step ──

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
        <Text style={[typography.h1, { color: colors.text, marginBottom: spacing.xs }]}>
          Create account
        </Text>
        <Text style={[typography.body, { color: colors.textSecondary, marginBottom: spacing.xl }]}>
          Your plants will sync across all your devices.
        </Text>

        {/* Name */}
        <Text style={[typography.bodySmall, { color: colors.text, fontWeight: '600', marginBottom: spacing.xs }]}>
          Name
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
          placeholder="Your name"
          placeholderTextColor={colors.textMuted}
          value={name}
          onChangeText={setName}
          textContentType="name"
          autoCapitalize="words"
        />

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
          placeholder="Min. 8 characters"
          placeholderTextColor={colors.textMuted}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          textContentType="newPassword"
          returnKeyType="go"
          onSubmitEditing={handleSignUp}
        />

        {error && (
          <Text style={[typography.bodySmall, { color: colors.statusError, marginBottom: spacing.md, textAlign: 'center' }]}>
            {error}
          </Text>
        )}

        <TouchableOpacity
          onPress={handleSignUp}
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
            <Text style={[typography.button, { color: colors.textOnPrimary }]}>Create account</Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => navigation.navigate('Login')}
          activeOpacity={0.7}
          style={styles.linkRow}
        >
          <Text style={[typography.bodySmall, { color: colors.textSecondary }]}>
            Already have an account?{' '}
          </Text>
          <Text style={[typography.bodySmall, { color: colors.primary, fontWeight: '600' }]}>
            Sign in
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
