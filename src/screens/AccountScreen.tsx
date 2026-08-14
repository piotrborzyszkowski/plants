import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Alert } from 'react-native';
import { useTheme } from '../theme';
import { Screen, AppBar, Card, Button, Chip, Icon } from '../components';
import { useAuth, useSubscription, useConditions, useSync } from '../data';
import { PLAN_INFO } from '../services';
import { LOCATION_LABELS } from '../models';
import type { LocationKind } from '../models';
import type { RootStackScreenProps } from '../navigation/types';

/** The places the app can hold, in the order they are offered. */
const PLACES: LocationKind[] = ['garden', 'home'];

/** "March 4, 2027" from an ISO date string. */
function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

/** "Last synced 5 minutes ago" — rough by design, this is a status line, not a clock. */
function formatRelative(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  const minutes = Math.round(ms / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

type Props = RootStackScreenProps<'Account'>;

/**
 * Account overview for a signed-in user. Signed-out users are routed
 * to the Auth screen instead (see the Home app-bar entry point), but
 * this screen also degrades gracefully by offering sign-in.
 */
export const AccountScreen: React.FC<Props> = ({ navigation }) => {
  const { colors, typography, spacing, radii } = useTheme();
  const { user, isAuthenticated, signOut } = useAuth();
  const { subscription, isSubscribed, cancelSubscription } = useSubscription();
  const { locationFor } = useConditions();
  const sync = useSync();
  const [signingOut, setSigningOut] = useState(false);
  const [canceling, setCanceling] = useState(false);

  const handleSyncNow = useCallback(() => {
    void sync.syncNow();
  }, [sync]);

  const handleBack = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handleCancelSubscription = useCallback(() => {
    if (!subscription) return;
    Alert.alert(
      'Cancel Premium?',
      `You'll keep access to AI features until ${formatDate(subscription.currentPeriodEnd)}. After that, your plan won't renew.`,
      [
        { text: 'Keep Premium', style: 'cancel' },
        {
          text: 'Cancel subscription',
          style: 'destructive',
          onPress: async () => {
            setCanceling(true);
            try {
              await cancelSubscription();
            } catch (error) {
              console.warn('[Account] Cancel failed:', error);
              Alert.alert(
                'Something went wrong',
                "We couldn't cancel your subscription. Please try again.",
              );
            } finally {
              setCanceling(false);
            }
          },
        },
      ],
    );
  }, [subscription, cancelSubscription]);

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
      <ScrollView
        contentContainerStyle={{
          padding: spacing.screenPadding,
          paddingBottom: spacing.xxl,
        }}
        showsVerticalScrollIndicator={false}
      >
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

        {/* ── Subscription ── */}
        {isSubscribed && subscription ? (
          <Card style={{ marginTop: spacing.md }}>
            <View style={styles.subHeader}>
              <Icon name="premium" size={20} color={colors.primary} />
              <Text
                style={[
                  typography.h3,
                  { color: colors.text, marginLeft: spacing.sm, flex: 1 },
                ]}
              >
                Plantera Premium
              </Text>
              <Chip
                label={subscription.status === 'active' ? 'Active' : 'Ending'}
                variant={subscription.status === 'active' ? 'ok' : 'warn'}
              />
            </View>

            <Text style={[typography.body, { color: colors.text, marginTop: spacing.ms }]}>
              {subscription.plan === 'yearly' ? 'Yearly' : 'Monthly'} — $
              {PLAN_INFO[subscription.plan].price} / {PLAN_INFO[subscription.plan].period}
            </Text>
            <Text
              style={[
                typography.bodySmall,
                { color: colors.textSecondary, marginTop: 2 },
              ]}
            >
              {subscription.status === 'active'
                ? `Renews on ${formatDate(subscription.currentPeriodEnd)}`
                : `Access ends on ${formatDate(subscription.currentPeriodEnd)} — it won't renew`}
            </Text>

            <View style={[styles.subActions, { marginTop: spacing.ms }]}>
              {subscription.status === 'active' ? (
                <>
                  <Button
                    variant="text"
                    size="sm"
                    label="Change plan"
                    onPress={() => navigation.navigate('Subscription')}
                    disabled={canceling}
                  />
                  <Button
                    variant="text"
                    size="sm"
                    label={canceling ? 'Canceling…' : 'Cancel subscription'}
                    onPress={handleCancelSubscription}
                    disabled={canceling}
                  />
                </>
              ) : (
                <Button
                  variant="secondary"
                  size="sm"
                  label="Resubscribe"
                  icon="premium"
                  onPress={() => navigation.navigate('Subscription')}
                />
              )}
            </View>
          </Card>
        ) : (
          <Card style={{ marginTop: spacing.md }}>
            <View style={styles.subHeader}>
              <Icon name="premium" size={20} color={colors.primary} />
              <Text
                style={[
                  typography.h3,
                  { color: colors.text, marginLeft: spacing.sm, flex: 1 },
                ]}
              >
                Get Plantera Premium
              </Text>
            </View>
            <Text
              style={[
                typography.bodySmall,
                { color: colors.textSecondary, marginTop: spacing.sm },
              ]}
            >
              Unlock AI plant identification, ranked suggestions and care
              details — $10/month or $90/year (25% off).
            </Text>
            <View style={{ marginTop: spacing.ms, alignItems: 'flex-start' }}>
              <Button
                variant="primary"
                size="sm"
                label="See plans"
                icon="premium"
                onPress={() => navigation.navigate('Subscription')}
              />
            </View>
          </Card>
        )}

        <Card style={{ marginTop: spacing.md }}>
          <Text style={[typography.h3, { color: colors.text }]}>Your places</Text>
          <Text
            style={[
              typography.bodySmall,
              { color: colors.textSecondary, marginTop: spacing.xs },
            ]}
          >
            Where your plants live — this is what lets us tell you whether
            something will survive your winter. Set up either, or both.
          </Text>

          {/* One row per place. Both are always offered: a set-up garden
              says nothing about whether the home has been described, and
              the two answer for different areas. */}
          {PLACES.map((kind) => {
            const location = locationFor(kind);
            return (
              <View
                key={kind}
                style={{
                  marginTop: spacing.md,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: spacing.sm,
                }}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[typography.body, { color: colors.text }]}>
                    {LOCATION_LABELS[kind]}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[
                      typography.caption,
                      { color: colors.textSecondary, marginTop: 2 },
                    ]}
                  >
                    {location
                      ? location.conditions.regionName ??
                        location.interpretation ??
                        'Set up'
                      : 'Not set up yet'}
                  </Text>
                </View>
                <Button
                  variant="secondary"
                  size="sm"
                  label={location ? 'Edit' : 'Set up'}
                  icon="settings"
                  onPress={() => navigation.navigate('Conditions', { kind })}
                />
              </View>
            );
          })}
        </Card>

        {sync.enabled ? (
          sync.backupUnavailable ? (
            <Card style={{ marginTop: spacing.md }}>
              <View style={styles.subHeader}>
                <Icon name="cloud" size={20} color={colors.primary} />
                <Text
                  style={[typography.h3, { color: colors.text, marginLeft: spacing.sm, flex: 1 }]}
                >
                  Cloud backup
                </Text>
              </View>
              <Text
                style={[typography.bodySmall, { color: colors.textSecondary, marginTop: spacing.sm }]}
              >
                Cloud backup needs Plantera Premium — your plants are safe on
                this device either way.
              </Text>
              <View style={{ marginTop: spacing.ms, alignItems: 'flex-start' }}>
                <Button
                  variant="primary"
                  size="sm"
                  label="See plans"
                  icon="premium"
                  onPress={() => navigation.navigate('Subscription')}
                />
              </View>
            </Card>
          ) : (
            <Card style={{ marginTop: spacing.md }}>
              <View style={styles.subHeader}>
                <Icon name="cloud" size={20} color={colors.primary} />
                <Text
                  style={[typography.h3, { color: colors.text, marginLeft: spacing.sm, flex: 1 }]}
                >
                  Cloud backup
                </Text>
              </View>
              <Text
                style={[typography.bodySmall, { color: colors.textSecondary, marginTop: spacing.sm }]}
              >
                {sync.lastSyncedAt
                  ? `Last synced ${formatRelative(sync.lastSyncedAt)}`
                  : 'Not yet synced'}
                {sync.pendingCount > 0
                  ? ` · ${sync.pendingCount} change${sync.pendingCount === 1 ? '' : 's'} waiting to upload`
                  : ''}
              </Text>
              {/* Only ever shown after a sync the user explicitly asked for
                  — background failures recover on the next trigger and stay
                  quiet. One line, no alert. */}
              {sync.lastManualProblem ? (
                <Text
                  style={[typography.bodySmall, { color: colors.textMuted, marginTop: spacing.xs }]}
                >
                  {sync.lastManualProblem}
                </Text>
              ) : null}
              <View style={{ marginTop: spacing.ms, alignItems: 'flex-start' }}>
                <Button
                  variant="secondary"
                  size="sm"
                  label={sync.syncing ? 'Syncing…' : 'Sync now'}
                  icon="refresh"
                  onPress={handleSyncNow}
                  disabled={sync.syncing}
                />
              </View>
            </Card>
          )
        ) : (
          <Card style={{ marginTop: spacing.md }}>
            <Text style={[typography.bodySmall, { color: colors.textSecondary }]}>
              All plant data is stored locally on this device — with or without
              an account or subscription.
            </Text>
          </Card>
        )}

        <View style={{ marginTop: spacing.lg }}>
          <Button
            variant="secondary"
            label={signingOut ? 'Signing out…' : 'Sign out'}
            icon="logout"
            onPress={handleSignOut}
            disabled={signingOut}
          />
        </View>
      </ScrollView>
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
  subHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  subActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
  },
});
