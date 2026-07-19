import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { useTheme } from '../theme';
import { Screen, AppBar, Card, Button, Tabs, TextField, Icon } from '../components';
import { useAuth, useSubscription } from '../data';
import type { RootStackScreenProps } from '../navigation/types';

type Props = RootStackScreenProps<'Auth'>;

type AuthMode = 'signIn' | 'signUp';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;

export const AuthScreen: React.FC<Props> = ({ navigation, route }) => {
  const { colors, typography, spacing, radii } = useTheme();
  const { signIn, signUp, isAuthenticated } = useAuth();
  const { isSubscribed, status: subscriptionStatus } = useSubscription();

  const reason = route.params?.reason;

  const [mode, setMode] = useState<AuthMode>(route.params?.mode ?? 'signIn');
  const isSignUp = mode === 'signUp';

  // ── Form state ──

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [emailError, setEmailError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [confirmError, setConfirmError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Once signed in, hand off to the paywall when there's no active
  // subscription (the market-standard "paywall right after sign-up"),
  // otherwise just close. Waits for subscription state to be known so
  // subscribers aren't flashed a paywall.
  useEffect(() => {
    if (!isAuthenticated || subscriptionStatus !== 'ready') return;
    if (!isSubscribed) {
      navigation.replace('Subscription', reason ? { reason } : undefined);
    } else if (navigation.canGoBack()) {
      navigation.goBack();
    }
  }, [isAuthenticated, subscriptionStatus, isSubscribed, navigation, reason]);

  // ── Handlers ──

  const handleClose = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handleModeChange = useCallback((key: string) => {
    setMode(key as AuthMode);
    setSubmitError('');
    setEmailError('');
    setPasswordError('');
    setConfirmError('');
  }, []);

  const validate = useCallback((): boolean => {
    let valid = true;

    if (!EMAIL_REGEX.test(email.trim())) {
      setEmailError('Enter a valid email address.');
      valid = false;
    } else {
      setEmailError('');
    }

    if (password.length < MIN_PASSWORD_LENGTH) {
      setPasswordError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      valid = false;
    } else {
      setPasswordError('');
    }

    if (isSignUp && confirmPassword !== password) {
      setConfirmError("Passwords don't match.");
      valid = false;
    } else {
      setConfirmError('');
    }

    return valid;
  }, [email, password, confirmPassword, isSignUp]);

  const handleSubmit = useCallback(async () => {
    if (submitting) return;
    setSubmitError('');
    if (!validate()) return;

    setSubmitting(true);
    try {
      if (isSignUp) {
        await signUp(email.trim(), password, name.trim() || undefined);
      } else {
        await signIn(email.trim(), password);
      }
      // Success closes the screen via the isAuthenticated effect above.
    } catch (error) {
      const message =
        error instanceof Error && error.message
          ? error.message
          : 'Something went wrong. Please try again.';
      setSubmitError(message);
      setSubmitting(false);
    }
  }, [submitting, validate, isSignUp, signUp, signIn, email, password, name]);

  // ── Close (X) button for the app bar ──

  const closeAction = (
    <TouchableOpacity
      onPress={handleClose}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      accessibilityRole="button"
      accessibilityLabel="Close"
      disabled={submitting}
    >
      <Icon name="close" size={26} color={submitting ? colors.disabled : colors.primary} />
    </TouchableOpacity>
  );

  return (
    <Screen padding={0}>
      <AppBar
        title={isSignUp ? 'Create account' : 'Sign in'}
        rightAction={closeAction}
      />

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={{
            padding: spacing.screenPadding,
            paddingBottom: spacing.xxl,
          }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Why-am-I-here banner, when opened from a gated flow */}
          {reason ? (
            <View
              style={[
                styles.reasonBanner,
                {
                  backgroundColor: colors.primarySoft,
                  borderRadius: radii.lg,
                  padding: spacing.md,
                  marginBottom: spacing.lg,
                  gap: spacing.sm,
                },
              ]}
            >
              <Icon name="info" size={20} color={colors.primary} />
              <Text
                style={[typography.bodySmall, { color: colors.text, flex: 1 }]}
              >
                {reason}
              </Text>
            </View>
          ) : null}

          <Tabs
            tabs={[
              { key: 'signIn', label: 'Sign in' },
              { key: 'signUp', label: 'Create account' },
            ]}
            activeKey={mode}
            onChange={handleModeChange}
          />

          <Card style={{ marginTop: spacing.lg }}>
            <View style={{ gap: spacing.md }}>
              {isSignUp && (
                <TextField
                  label="Name (optional)"
                  placeholder="How should we greet you?"
                  value={name}
                  onChangeText={setName}
                  autoCapitalize="words"
                  autoComplete="name"
                  editable={!submitting}
                />
              )}

              <TextField
                label="Email"
                placeholder="you@example.com"
                value={email}
                onChangeText={(text) => {
                  setEmail(text);
                  if (emailError) setEmailError('');
                }}
                error={emailError || undefined}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                editable={!submitting}
              />

              <TextField
                label="Password"
                placeholder={
                  isSignUp ? `At least ${MIN_PASSWORD_LENGTH} characters` : 'Your password'
                }
                value={password}
                onChangeText={(text) => {
                  setPassword(text);
                  if (passwordError) setPasswordError('');
                }}
                error={passwordError || undefined}
                secureTextEntry
                autoCapitalize="none"
                autoComplete={isSignUp ? 'new-password' : 'current-password'}
                editable={!submitting}
              />

              {isSignUp && (
                <TextField
                  label="Confirm password"
                  placeholder="Repeat your password"
                  value={confirmPassword}
                  onChangeText={(text) => {
                    setConfirmPassword(text);
                    if (confirmError) setConfirmError('');
                  }}
                  error={confirmError || undefined}
                  secureTextEntry
                  autoCapitalize="none"
                  autoComplete="new-password"
                  editable={!submitting}
                />
              )}
            </View>

            {/* API / submit error */}
            {submitError ? (
              <View
                style={[
                  styles.errorBanner,
                  {
                    backgroundColor: colors.statusErrorSoft,
                    borderRadius: radii.lg,
                    padding: spacing.ms,
                    marginTop: spacing.md,
                    gap: spacing.sm,
                  },
                ]}
              >
                <Icon name="alert" size={18} color={colors.statusError} />
                <Text
                  style={[typography.bodySmall, { color: colors.statusError, flex: 1 }]}
                >
                  {submitError}
                </Text>
              </View>
            ) : null}

            <View style={{ marginTop: spacing.lg }}>
              {submitting ? (
                <View style={styles.submittingRow}>
                  <ActivityIndicator size="small" color={colors.primary} />
                  <Text
                    style={[
                      typography.button,
                      { color: colors.primary, marginLeft: spacing.sm },
                    ]}
                  >
                    {isSignUp ? 'Creating your account…' : 'Signing in…'}
                  </Text>
                </View>
              ) : (
                <Button
                  variant="primary"
                  label={isSignUp ? 'Create account' : 'Sign in'}
                  onPress={handleSubmit}
                />
              )}
            </View>
          </Card>

          {/* Footnote — accounts are optional for local use */}
          <Text
            style={[
              typography.caption,
              {
                color: colors.textSecondary,
                textAlign: 'center',
                marginTop: spacing.lg,
              },
            ]}
          >
            An account (with Plantera Premium) is only needed for features
            that use the Plantera backend, like AI plant identification.
            Your plants stay on your device either way.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
};

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  reasonBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  submittingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
  },
});
