import React from 'react';
import { View, Text, ActivityIndicator, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTheme } from '../theme';
import { useAuth } from '../data/AuthContext';
import { Button } from './Button';
import { Icon } from './Icon';

interface AuthGateProps {
  /**
   * Explains why an account is needed here, shown in the prompt and
   * forwarded to the Auth screen (e.g. "Plant identification uses your
   * Plantera account.").
   */
  reason: string;
  /**
   * Called when the user declines to sign in. Typically backs out of
   * the flow (`navigation.goBack`).
   */
  onCancel: () => void;
  children: React.ReactNode;
}

/**
 * Gate for screens that perform API-backed operations.
 *
 * Accounts are optional for general use of the app, but required for
 * anything that talks to the backend. Wrap the API-backed content in
 * <AuthGate>: signed-in users see it as normal, signed-out users get a
 * full-screen prompt to sign in (or cancel out of the flow).
 */
export const AuthGate: React.FC<AuthGateProps> = ({ reason, onCancel, children }) => {
  const { colors, typography, spacing, radii } = useTheme();
  const { status } = useAuth();
  const navigation = useNavigation();

  if (status === 'signedIn') {
    return <>{children}</>;
  }

  if (status === 'restoring') {
    return (
      <View style={[styles.centered, { backgroundColor: colors.bg }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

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
        <Icon name="account" size={48} color={colors.primary} />
      </View>

      <Text style={[typography.h2, { color: colors.text, textAlign: 'center' }]}>
        Account needed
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
        {reason}
      </Text>

      <View style={styles.actions}>
        <Button
          variant="primary"
          label="Sign in or create account"
          icon="account"
          onPress={() => navigation.navigate('Auth', { reason })}
        />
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
