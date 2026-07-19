import React from 'react';
import { View, Text, ActivityIndicator, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTheme } from '../theme';
import { useAuth } from '../data/AuthContext';
import { useSubscription } from '../data/SubscriptionContext';
import { Button } from './Button';
import { Icon } from './Icon';
import type { IconName } from './Icon';

interface AuthGateProps {
  /**
   * Explains why an account + subscription is needed here, shown in the
   * prompts and forwarded to the Auth / Subscription screens.
   */
  reason: string;
  /**
   * Called when the user declines. Typically backs out of the flow
   * (`navigation.goBack`).
   */
  onCancel: () => void;
  children: React.ReactNode;
}

/**
 * Gate for screens that perform API-backed operations.
 *
 * Accounts and Plantera Premium are optional for general use of the
 * app, but API-backed features need both. The gate runs two stages:
 *
 *   1. signed out          → prompt to sign in / create an account
 *   2. signed in, no active
 *      subscription        → prompt to subscribe (paywall)
 *
 * Each stage is cancellable — declining backs out of the flow via
 * `onCancel`. Once both pass, children render as normal.
 */
export const AuthGate: React.FC<AuthGateProps> = ({ reason, onCancel, children }) => {
  const { colors, typography, spacing, radii } = useTheme();
  const { status: authStatus } = useAuth();
  const { isSubscribed, status: subscriptionStatus } = useSubscription();
  const navigation = useNavigation();

  // ── Stage checks ──

  if (authStatus === 'restoring' || (authStatus === 'signedIn' && subscriptionStatus === 'restoring')) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.bg }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (authStatus === 'signedIn' && isSubscribed) {
    return <>{children}</>;
  }

  // ── Prompt (stage 1: account, stage 2: subscription) ──

  const needsAccount = authStatus !== 'signedIn';

  const icon: IconName = needsAccount ? 'account' : 'premium';
  const title = needsAccount ? 'Account needed' : 'Premium needed';
  const message = needsAccount
    ? reason
    : `${reason} Premium is $10/month or $90/year (25% off).`;
  const ctaLabel = needsAccount ? 'Sign in or create account' : 'See Premium plans';
  const handleCta = () => {
    if (needsAccount) {
      navigation.navigate('Auth', { reason });
    } else {
      navigation.navigate('Subscription', { reason });
    }
  };

  return (
    <View
      style={[
        styles.centered,
        { backgroundColor: colors.bg, padding: spacing.screenPadding },
      ]}
    >
      <View
        style={[
          styles.iconContainer,
          {
            backgroundColor: colors.primarySoft,
            borderRadius: radii.full,
            padding: spacing.lg,
            marginBottom: spacing.lg,
          },
        ]}
      >
        <Icon name={icon} size={48} color={colors.primary} />
      </View>

      <Text style={[typography.h2, { color: colors.text, textAlign: 'center' }]}>
        {title}
      </Text>
      <Text
        style={[
          typography.body,
          {
            color: colors.textSecondary,
            textAlign: 'center',
            marginTop: spacing.sm,
            marginBottom: spacing.xl,
          },
        ]}
      >
        {message}
      </Text>

      <View style={styles.actions}>
        <Button variant="primary" label={ctaLabel} icon={icon} onPress={handleCta} />
        <View style={{ marginTop: spacing.sm }}>
          <Button variant="text" label="Cancel" onPress={onCancel} />
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: {
    width: '100%',
    alignItems: 'center',
  },
});
