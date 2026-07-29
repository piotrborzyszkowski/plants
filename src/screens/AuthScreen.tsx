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
import {
  validatePassword,
  describePasswordProblems,
  PASSWORD_MIN_LENGTH,
  PASSWORD_RULE_HINT,
} from '../api';
import type { RootStackScreenProps } from '../navigation/types';

type Props = RootStackScreenProps<'Auth'>;

type AuthMode = 'signIn' | 'signUp';

/**
 * Which step of the flow is on screen. The confirmation step isn't
 * listed here — it's driven by `pendingConfirmation` from AuthContext,
 * which survives navigation and knows which email is waiting.
 */
type Step = 'credentials' | 'forgotEmail' | 'resetPassword';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Cognito emails a six-digit code for both confirmation and reset. */
const CODE_LENGTH = 6;

export const AuthScreen: React.FC<Props> = ({ navigation, route }) => {
  const { colors, typography, spacing, radii } = useTheme();
  const {
    signIn,
    signUp,
    isAuthenticated,
    pendingConfirmation,
    confirmSignUp,
    resendConfirmationCode,
    cancelConfirmation,
    startConfirmation,
    forgotPassword,
    confirmForgotPassword,
  } = useAuth();
  const { isSubscribed, status: subscriptionStatus } = useSubscription();

  const reason = route.params?.reason;

  const [mode, setMode] = useState<AuthMode>(route.params?.mode ?? 'signIn');
  const [step, setStep] = useState<Step>('credentials');
  const isSignUp = mode === 'signUp';

  // ── Form state ──

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [code, setCode] = useState('');

  const [emailError, setEmailError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [confirmError, setConfirmError] = useState('');
  const [codeError, setCodeError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [notice, setNotice] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const isConfirming = pendingConfirmation !== null;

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

  // ── Helpers ──

  const clearMessages = useCallback(() => {
    setSubmitError('');
    setNotice('');
    setEmailError('');
    setPasswordError('');
    setConfirmError('');
    setCodeError('');
  }, []);

  const describeError = useCallback((error: unknown): string => {
    return error instanceof Error && error.message
      ? error.message
      : 'Something went wrong. Please try again.';
  }, []);

  /** Runs `action`, funnelling failures into the error banner. */
  const run = useCallback(
    async (action: () => Promise<void>) => {
      if (submitting) return;
      setSubmitError('');
      setNotice('');
      setSubmitting(true);
      try {
        await action();
      } catch (error) {
        setSubmitError(describeError(error));
      } finally {
        setSubmitting(false);
      }
    },
    [submitting, describeError],
  );

  // ── Handlers ──

  const handleClose = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handleModeChange = useCallback(
    (key: string) => {
      setMode(key as AuthMode);
      clearMessages();
    },
    [clearMessages],
  );

  const validateCredentials = useCallback((): boolean => {
    let valid = true;

    if (!EMAIL_REGEX.test(email.trim())) {
      setEmailError('Enter a valid email address.');
      valid = false;
    } else {
      setEmailError('');
    }

    // The policy applies to passwords being *set*. On sign-in the pool
    // is the judge — an existing password predating a policy change must
    // still get through to Cognito.
    if (isSignUp) {
      const result = validatePassword(password);
      setPasswordError(result.valid ? '' : describePasswordProblems(result.problems));
      valid = valid && result.valid;
    } else if (!password) {
      setPasswordError('Enter your password.');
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

  const handleSubmit = useCallback(() => {
    if (!validateCredentials()) return;
    return run(async () => {
      if (isSignUp) {
        await signUp(email.trim(), password, name.trim() || undefined);
      } else {
        await signIn(email.trim(), password);
      }
      // Success either closes the screen via the isAuthenticated effect
      // above, or leaves `pendingConfirmation` set and shows the code step.
    });
  }, [validateCredentials, run, isSignUp, signUp, signIn, email, password, name]);

  const validateCode = useCallback((): boolean => {
    if (code.trim().length < CODE_LENGTH) {
      setCodeError(`Enter the ${CODE_LENGTH}-digit code from your email.`);
      return false;
    }
    setCodeError('');
    return true;
  }, [code]);

  const handleConfirm = useCallback(() => {
    if (!validateCode()) return;
    return run(async () => {
      await confirmSignUp(code);
      setCode('');
      // With the password from this session still known the user is now
      // signed in and this screen closes, so this notice is only ever
      // seen on the other path — arriving here from a password reset,
      // where there was no password to remember.
      setNotice('Your email is confirmed. You can sign in or reset your password now.');
    });
  }, [validateCode, run, confirmSignUp, code]);

  const handleResend = useCallback(() => {
    return run(async () => {
      await resendConfirmationCode();
      setNotice('We sent a new code. It can take a minute to arrive.');
    });
  }, [run, resendConfirmationCode]);

  const handleCancelConfirmation = useCallback(() => {
    cancelConfirmation();
    setCode('');
    clearMessages();
  }, [cancelConfirmation, clearMessages]);

  const handleForgotPassword = useCallback(() => {
    if (!EMAIL_REGEX.test(email.trim())) {
      setEmailError('Enter a valid email address.');
      return;
    }
    return run(async () => {
      const outcome = await forgotPassword(email.trim());
      if (outcome.needsConfirmation) {
        // Never-confirmed account: the confirmation step takes over via
        // `pendingConfirmation`, and a code is already on its way.
        setNotice('');
        return;
      }
      setStep('resetPassword');
      setPassword('');
      setConfirmPassword('');
      setNotice(
        `We emailed a reset code to ${outcome.destination ?? email.trim()}.`,
      );
    });
  }, [run, forgotPassword, email]);

  const handleConfirmInstead = useCallback(() => {
    if (!EMAIL_REGEX.test(email.trim())) {
      setEmailError('Enter a valid email address.');
      return;
    }
    startConfirmation(email.trim());
  }, [email, startConfirmation]);

  const handleResetPassword = useCallback(() => {
    let valid = validateCode();
    const policy = validatePassword(password);
    setPasswordError(policy.valid ? '' : describePasswordProblems(policy.problems));
    valid = valid && policy.valid;
    if (confirmPassword !== password) {
      setConfirmError("Passwords don't match.");
      valid = false;
    } else {
      setConfirmError('');
    }
    if (!valid) return;

    return run(async () => {
      await confirmForgotPassword(email.trim(), code, password);
      // Signed in with the new password; the effect above closes up.
    });
  }, [validateCode, run, confirmForgotPassword, email, code, password, confirmPassword]);

  const goToStep = useCallback(
    (next: Step) => {
      setStep(next);
      setCode('');
      clearMessages();
    },
    [clearMessages],
  );

  // ── Chrome ──

  const title = isConfirming
    ? 'Confirm your email'
    : step === 'forgotEmail'
      ? 'Reset password'
      : step === 'resetPassword'
        ? 'Choose a new password'
        : isSignUp
          ? 'Create account'
          : 'Sign in';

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

  const banner = (
    kind: 'info' | 'error',
    text: string,
    icon: 'info' | 'alert',
  ) => (
    <View
      style={[
        styles.banner,
        {
          backgroundColor:
            kind === 'error' ? colors.statusErrorSoft : colors.primarySoft,
          borderRadius: radii.lg,
          padding: spacing.ms,
          marginTop: spacing.md,
          gap: spacing.sm,
        },
      ]}
    >
      <Icon
        name={icon}
        size={18}
        color={kind === 'error' ? colors.statusError : colors.primary}
      />
      <Text
        style={[
          typography.bodySmall,
          { color: kind === 'error' ? colors.statusError : colors.text, flex: 1 },
        ]}
      >
        {text}
      </Text>
    </View>
  );

  const submitRow = (label: string, busyLabel: string, onPress: () => void) =>
    submitting ? (
      <View style={styles.submittingRow}>
        <ActivityIndicator size="small" color={colors.primary} />
        <Text
          style={[typography.button, { color: colors.primary, marginLeft: spacing.sm }]}
        >
          {busyLabel}
        </Text>
      </View>
    ) : (
      <Button variant="primary" label={label} onPress={onPress} />
    );

  // ── Step content ──

  const codeField = (
    <TextField
      label="Confirmation code"
      placeholder={`${CODE_LENGTH}-digit code`}
      value={code}
      onChangeText={(text) => {
        setCode(text);
        if (codeError) setCodeError('');
      }}
      error={codeError || undefined}
      keyboardType="number-pad"
      autoCapitalize="none"
      autoComplete="one-time-code"
      textContentType="oneTimeCode"
      maxLength={CODE_LENGTH}
      editable={!submitting}
    />
  );

  const renderConfirmation = () => (
    <Card style={{ marginTop: spacing.lg }}>
      <Text style={[typography.body, { color: colors.textSecondary }]}>
        We emailed a {CODE_LENGTH}-digit code to{' '}
        <Text style={{ color: colors.text }}>
          {pendingConfirmation?.destination ?? pendingConfirmation?.email}
        </Text>
        . Enter it to finish setting up your account.
      </Text>

      <View style={{ marginTop: spacing.md }}>{codeField}</View>

      {submitError ? banner('error', submitError, 'alert') : null}
      {notice ? banner('info', notice, 'info') : null}

      <View style={{ marginTop: spacing.lg }}>
        {submitRow('Confirm', 'Confirming…', handleConfirm)}
      </View>

      <View style={{ marginTop: spacing.sm }}>
        <Button
          variant="text"
          label="Send a new code"
          onPress={handleResend}
          disabled={submitting}
        />
      </View>
      <Button
        variant="text"
        label="Use a different email"
        onPress={handleCancelConfirmation}
        disabled={submitting}
      />
    </Card>
  );

  const renderForgotEmail = () => (
    <Card style={{ marginTop: spacing.lg }}>
      <Text style={[typography.body, { color: colors.textSecondary }]}>
        Enter the email on your account and we'll send you a code to set a
        new password.
      </Text>

      <View style={{ marginTop: spacing.md }}>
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
      </View>

      {submitError ? banner('error', submitError, 'alert') : null}
      {notice ? banner('info', notice, 'info') : null}

      <View style={{ marginTop: spacing.lg }}>
        {submitRow('Send reset code', 'Sending…', handleForgotPassword)}
      </View>

      {/* A password can't be reset until the account's email is
          confirmed. That case routes here automatically, but the signal
          it relies on is a Cognito message string — so offer the way in
          directly, always. */}
      <View style={{ marginTop: spacing.sm }}>
        <Button
          variant="text"
          label="Never confirmed your email? Enter your code"
          onPress={handleConfirmInstead}
          disabled={submitting}
        />
      </View>
      <Button
        variant="text"
        label="Back to sign in"
        onPress={() => goToStep('credentials')}
        disabled={submitting}
      />
    </Card>
  );

  const renderResetPassword = () => (
    <Card style={{ marginTop: spacing.lg }}>
      <View style={{ gap: spacing.md }}>
        {codeField}
        <TextField
          label="New password"
          placeholder={`At least ${PASSWORD_MIN_LENGTH} characters`}
          value={password}
          onChangeText={(text) => {
            setPassword(text);
            if (passwordError) setPasswordError('');
          }}
          error={passwordError || undefined}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="new-password"
          editable={!submitting}
        />
        {!passwordError ? (
          <Text style={[typography.caption, { color: colors.textSecondary }]}>
            {PASSWORD_RULE_HINT}
          </Text>
        ) : null}
        <TextField
          label="Confirm new password"
          placeholder="Repeat your new password"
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
      </View>

      {submitError ? banner('error', submitError, 'alert') : null}
      {notice ? banner('info', notice, 'info') : null}

      <View style={{ marginTop: spacing.lg }}>
        {submitRow('Set new password', 'Saving…', handleResetPassword)}
      </View>
      <View style={{ marginTop: spacing.sm }}>
        <Button
          variant="text"
          label="Back to sign in"
          onPress={() => goToStep('credentials')}
          disabled={submitting}
        />
      </View>
    </Card>
  );

  const renderCredentials = () => (
    <>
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
              isSignUp ? `At least ${PASSWORD_MIN_LENGTH} characters` : 'Your password'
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

          {isSignUp && !passwordError ? (
            <Text style={[typography.caption, { color: colors.textSecondary }]}>
              {PASSWORD_RULE_HINT}
            </Text>
          ) : null}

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

        {submitError ? banner('error', submitError, 'alert') : null}
        {notice ? banner('info', notice, 'info') : null}

        <View style={{ marginTop: spacing.lg }}>
          {submitRow(
            isSignUp ? 'Create account' : 'Sign in',
            isSignUp ? 'Creating your account…' : 'Signing in…',
            handleSubmit,
          )}
        </View>

        {!isSignUp && (
          <View style={{ marginTop: spacing.sm }}>
            <Button
              variant="text"
              label="Forgot your password?"
              onPress={() => goToStep('forgotEmail')}
              disabled={submitting}
            />
          </View>
        )}
      </Card>
    </>
  );

  return (
    <Screen padding={0}>
      <AppBar title={title} rightAction={closeAction} />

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
          {reason && !isConfirming ? (
            <View
              style={[
                styles.banner,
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
              <Text style={[typography.bodySmall, { color: colors.text, flex: 1 }]}>
                {reason}
              </Text>
            </View>
          ) : null}

          {isConfirming
            ? renderConfirmation()
            : step === 'forgotEmail'
              ? renderForgotEmail()
              : step === 'resetPassword'
                ? renderResetPassword()
                : renderCredentials()}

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
  banner: {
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
