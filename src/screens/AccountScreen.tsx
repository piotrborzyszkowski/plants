import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, Alert } from 'react-native';
import { useTheme } from '../theme';
import { Screen, AppBar, Card, Button, Chip, Icon } from '../components';
import { useAuth } from '../data';
import type { RootStackScreenProps } from '../navigation/types';

type Props = RootStackScreenProps<'Account'>;

/**
 * Account overview for a signed-in user. Signed-out users are routed
 * to the Auth screen instead (see the Home app-bar entry point), but
 * this screen also degrades gracefully by offering sign-in.
 */
export const AccountScreen: React.FC<Props> = ({ navigation }) => {
  const { colors, typography, spacing, radii } = useTheme();
  const { user, isAuthenticated, signOut } = useAuth();
  const [signingOut, setSigningOut] = useState(false);

  const handleBack = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handleSignOut = useCallback(() => {
    Alert.alert(
      'Sign out?',
      'Your plants stay on this device. Features that use the Plantera backend will need you to sign in again.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Sign out',
          style: 'destructive',
          onPress: async () => {
            setSigningOut(true);
            try {
              await signOut();
              navigation.goBack();
            } finally {
              setSigningOut(false);
            }
          },
        },
      ],
    );
  }, [signOut, navigation]);

  // ── Signed-out fallback ──

  if (!isAuthenticated || !user) {
    return (
      <Screen padding={0}>
        <AppBar title="Account" onBack={handleBack} />
        <View style={[styles.centered, { padding: spacing.screenPadding }]}>
          <Icon name="account" size={56} color={colors.textMuted} />
          <Text
            style={[
              typography.h3,
              { color: colors.text, textAlign: 'center', marginTop: spacing.md },
            ]}
          >
            You're not signed in
          </Text>
          <Text
            style={[
              typography.bodySmall,
              {
                color: colors.textSecondary,
                textAlign: 'center',
                marginTop: spacing.sm,
                marginBottom: spacing.lg,
              },
            ]}
          >
            Sign in to unlock features that use the Plantera backend.
          </Text>
          <Button
            variant="primary"
            label="Sign in or create account"
            icon="account"
            onPress={() => navigation.navigate('Auth')}
          />
        </View>
      </Screen>
    );
  }

  // ── Signed-in view ──

  return (
    <Screen padding={0}>
      <AppBar title="Account" onBack={handleBack} />
      <View style={{ padding: spacing.screenPadding }}>
        <Card>
          <View style={styles.profileRow}>
            <View
              style={[
                styles.avatar,
                {
                  backgroundColor: colors.primarySoft,
                  borderRadius: radii.full,
                  marginRight: spacing.md,
                },
              ]}
            >
              <Icon name="account" size={36} color={colors.primary} />
            </View>
            <View style={styles.profileInfo}>
              <Text
                style={[typography.h3, { color: colors.text }]}
                numberOfLines={1}
              >
                {user.name || user.email}
              </Text>
              {user.name ? (
                <Text
                  style={[
                    typography.bodySmall,
                    { color: colors.textSecondary, marginTop: 2 },
                  ]}
                  numberOfLines={1}
                >
                  {user.email}
                </Text>
              ) : null}
              <View style={[styles.chipRow, { marginTop: spacing.sm }]}>
                <Chip label="Signed in" icon="check" variant="ok" />
              </View>
            </View>
          </View>
        </Card>

        <Card style={{ marginTop: spacing.md }}>
          <Text style={[typography.bodySmall, { color: colors.textSecondary }]}>
            Your account unlocks backend features such as AI plant
            identification and suggestions. All plant data is still stored
            locally on this device.
          </Text>
        </Card>

        <View style={{ marginTop: spacing.lg }}>
          <Button
            variant="secondary"
            label={signingOut ? 'Signing out…' : 'Sign out'}
            icon="logout"
            onPress={handleSignOut}
            disabled={signingOut}
          />
        </View>
      </View>
    </Screen>
  );
};

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatar: {
    width: 64,
    height: 64,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileInfo: {
    flex: 1,
  },
  chipRow: {
    flexDirection: 'row',
  },
});
