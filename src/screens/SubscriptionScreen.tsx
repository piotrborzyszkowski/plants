import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { useTheme } from '../theme';
import { Screen, AppBar, Card, Button, Chip, Icon } from '../components';
import { useSubscription } from '../data';
import { PLAN_INFO } from '../services';
import type { SubscriptionPlan } from '../services';
import type { RootStackScreenProps } from '../navigation/types';

type Props = RootStackScreenProps<'Subscription'>;

/** What an active subscription unlocks (the API-backed features). */
const PREMIUM_FEATURES = [
  'AI plant identification from a photo, voice note or description',
  'Ranked plant suggestions with match scores',
  'Care details filled in for you — watering, light, soil & pH',
];

/** What stays free, without a subscription (or even an account). */
const FREE_FEATURES = [
  'Your plants and areas, stored on your device',
  'Care reminders and notifications',
  'Adding and editing plants manually, with photos and notes',
];

export const SubscriptionScreen: React.FC<Props> = ({ navigation, route }) => {
  const { colors, typography, spacing, radii } = useTheme();
  const { subscription, isSubscribed, subscribe } = useSubscription();

  const reason = route.params?.reason;
  const currentPlan = isSubscribed ? subscription?.plan : undefined;

  // Yearly preselected — the incentivised default.
  const [selectedPlan, setSelectedPlan] = useState<SubscriptionPlan>(
    currentPlan ?? 'yearly',
  );
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const isSwitch = isSubscribed && currentPlan !== undefined;
  const selectionUnchanged = isSwitch && selectedPlan === currentPlan;

  // ── Handlers ──

  const handleClose = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handleSubscribe = useCallback(async () => {
    if (submitting || selectionUnchanged) return;
    setSubmitError('');
    setSubmitting(true);
    try {
      await subscribe(selectedPlan);
      navigation.goBack();
    } catch (error) {
      const message =
        error instanceof Error && error.message
          ? error.message
          : 'Something went wrong. Please try again.';
      setSubmitError(message);
      setSubmitting(false);
    }
  }, [submitting, selectionUnchanged, subscribe, selectedPlan, navigation]);

  // ── Plan card ──

  const renderPlanCard = (plan: SubscriptionPlan) => {
    const info = PLAN_INFO[plan];
    const isSelected = selectedPlan === plan;
    const isCurrent = currentPlan === plan;

    return (
      <TouchableOpacity
        key={plan}
        onPress={() => {
          setSelectedPlan(plan);
          setSubmitError('');
        }}
        disabled={submitting}
        activeOpacity={0.7}
        accessibilityRole="radio"
        accessibilityState={{ selected: isSelected }}
        accessibilityLabel={`${info.plan} plan, $${info.price} per ${info.period}${info.savingsLabel ? `, ${info.savingsLabel}` : ''}`}
        style={[
          styles.planCard,
          {
            backgroundColor: isSelected ? colors.primarySoft : colors.surface,
            borderColor: isSelected ? colors.primary : colors.border,
            borderRadius: radii.card,
            padding: spacing.md,
          },
        ]}
      >
        <View style={styles.planHeader}>
          {/* Radio indicator */}
          <View
            style={[
              styles.radioOuter,
              {
                borderColor: isSelected ? colors.primary : colors.border,
                marginRight: spacing.ms,
              },
            ]}
          >
            {isSelected && (
              <View
                style={[styles.radioInner, { backgroundColor: colors.primary }]}
              />
            )}
          </View>

          <View style={styles.planTitleBlock}>
            <View style={styles.planTitleRow}>
              <Text style={[typography.h3, { color: colors.text }]}>
                {plan === 'yearly' ? 'Yearly' : 'Monthly'}
              </Text>
              {!!info.savingsLabel && (
                <View style={{ marginLeft: spacing.sm }}>
                  <Chip label={info.savingsLabel} variant="ok" />
                </View>
              )}
              {isCurrent && (
                <View style={{ marginLeft: spacing.sm }}>
                  <Chip label="Current plan" variant="primary" />
                </View>
              )}
            </View>
            <Text
              style={[
                typography.bodySmall,
                { color: colors.textSecondary, marginTop: 2 },
              ]}
            >
              {plan === 'yearly'
                ? `$${info.price} / year — like $${info.monthlyEquivalent.toFixed(2)} a month`
                : `$${info.price} / month, billed monthly`}
            </Text>
          </View>

          <Text style={[typography.h2, { color: colors.text }]}>
            ${info.price}
          </Text>
        </View>
      </TouchableOpacity>
    );
  };

  // ── Feature list row ──

  const renderFeatureRow = (label: string, included: boolean, key: number) => (
    <View key={key} style={[styles.featureRow, { marginBottom: spacing.sm }]}>
      <Icon
        name={included ? 'check' : 'leaf'}
        size={18}
        color={included ? colors.statusOk : colors.textSecondary}
      />
      <Text
        style={[
          typography.bodySmall,
          { color: colors.text, flex: 1, marginLeft: spacing.sm },
        ]}
      >
        {label}
      </Text>
    </View>
  );

  const ctaLabel = isSwitch
    ? `Switch to ${selectedPlan === 'yearly' ? 'yearly' : 'monthly'}`
    : `Subscribe — $${PLAN_INFO[selectedPlan].price} / ${PLAN_INFO[selectedPlan].period}`;

  return (
    <Screen padding={0}>
      <AppBar
        title="Plantera Premium"
        rightAction={
          <TouchableOpacity
            onPress={handleClose}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel="Close"
            disabled={submitting}
          >
            <Icon
              name="close"
              size={26}
              color={submitting ? colors.disabled : colors.primary}
            />
          </TouchableOpacity>
        }
      />

      <ScrollView
        contentContainerStyle={{
          padding: spacing.screenPadding,
          paddingBottom: spacing.xxl,
        }}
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
            <Text style={[typography.bodySmall, { color: colors.text, flex: 1 }]}>
              {reason}
            </Text>
          </View>
        ) : null}

        {/* Hero */}
        <View style={styles.hero}>
          <View
            style={[
              styles.heroIcon,
              {
                backgroundColor: colors.primarySoft,
                borderRadius: radii.full,
                padding: spacing.md,
                marginBottom: spacing.md,
              },
            ]}
          >
            <Icon name="premium" size={36} color={colors.primary} />
          </View>
          <Text style={[typography.h2, { color: colors.text, textAlign: 'center' }]}>
            Let AI take care of the hard part
          </Text>
          <Text
            style={[
              typography.bodySmall,
              {
                color: colors.textSecondary,
                textAlign: 'center',
                marginTop: spacing.xs,
              },
            ]}
          >
            One plan, everything included.
          </Text>
        </View>

        {/* Premium features */}
        <Card style={{ marginTop: spacing.lg }}>
          <Text
            style={[typography.h3, { color: colors.text, marginBottom: spacing.ms }]}
          >
            Premium includes
          </Text>
          {PREMIUM_FEATURES.map((f, i) => renderFeatureRow(f, true, i))}
        </Card>

        {/* Free features */}
        <Card style={{ marginTop: spacing.md }}>
          <Text
            style={[typography.h3, { color: colors.text, marginBottom: spacing.ms }]}
          >
            Always free — no subscription needed
          </Text>
          {FREE_FEATURES.map((f, i) => renderFeatureRow(f, false, i))}
        </Card>

        {/* Plan selection */}
        <View style={{ marginTop: spacing.lg, gap: spacing.ms }}>
          {renderPlanCard('yearly')}
          {renderPlanCard('monthly')}
        </View>

        {/* Error */}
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

        {/* CTA */}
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
                Setting up your subscription…
              </Text>
            </View>
          ) : (
            <Button
              variant="primary"
              label={ctaLabel}
              onPress={handleSubscribe}
              disabled={selectionUnchanged}
            />
          )}
          <View style={{ marginTop: spacing.sm, alignItems: 'center' }}>
            <Button variant="text" label="Not now" onPress={handleClose} disabled={submitting} />
          </View>
        </View>

        {/* Footnote */}
        <Text
          style={[
            typography.caption,
            {
              color: colors.textSecondary,
              textAlign: 'center',
              marginTop: spacing.md,
            },
          ]}
        >
          Renews automatically. Cancel anytime from your account — you keep
          access until the end of the paid period.
        </Text>
      </ScrollView>
    </Screen>
  );
};

const styles = StyleSheet.create({
  reasonBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  hero: {
    alignItems: 'center',
  },
  heroIcon: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  planCard: {
    borderWidth: 1.5,
  },
  planHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  planTitleBlock: {
    flex: 1,
  },
  planTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  radioOuter: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioInner: {
    width: 12,
    height: 12,
    borderRadius: 6,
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
