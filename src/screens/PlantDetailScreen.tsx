import React, { useMemo, useCallback, useState, useEffect } from 'react';
import {
  View,
  Text,
  Image,
  ScrollView,
  ActivityIndicator,
  Modal,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import { useTheme } from '../theme';
import { Screen, AppBar, Card, Chip, Button, Icon, PlantCareProfile } from '../components';
import { ReminderListItem } from '../components/ReminderListItem';
import { usePlant, useArea, useAreas, useData, useConditions } from '../data';
import { useReminders } from '../data/RemindersContext';
import { PlantStatus, PlantHealth, derivePlantHealth } from '../models';
import type { CreateReminderInput, Reminder, ReminderOccurrence } from '../models';
import {
  buildCareSnapshot,
  fetchPlantProfile,
  isOutdoors,
  isSnapshotStale,
  profileToFormValues,
} from '../services';
import { describeSuggestionError, useCarePlan } from '../hooks';
import { buildEstablishmentReminder } from '../services/carePlan';
import type { RootStackScreenProps } from '../navigation/types';

type Props = RootStackScreenProps<'PlantDetail'>;

// ── Health chip mapping ──────────────────────────────────────────

const HEALTH_CONFIG: Record<
  PlantHealth,
  { label: string; variant: 'ok' | 'warn' | 'error'; icon: 'leaf' | 'alert' }
> = {
  [PlantHealth.HEALTHY]: { label: 'Looks fine', variant: 'ok', icon: 'leaf' },
  [PlantHealth.ATTENTION]: { label: 'Check soon', variant: 'warn', icon: 'alert' },
  [PlantHealth.CRITICAL]: { label: 'Needs help', variant: 'error', icon: 'alert' },
};

const STATUS_LABEL: Record<PlantStatus, string> = {
  [PlantStatus.EXISTING]: 'Existing',
  [PlantStatus.PLANNED]: 'Planned',
};

// ── Main screen ──────────────────────────────────────────────────

export const PlantDetailScreen: React.FC<Props> = ({ navigation, route }) => {
  const { colors, typography, spacing, radii, shadows } = useTheme();
  const plantId = route.params?.plantId;
  const justAdded = route.params?.justAdded ?? false;
  const { plant, loading } = usePlant(plantId);
  const { area } = useArea(plant?.areaId ?? undefined);
  const { areas } = useAreas();
  const { editPlant } = useData();
  const { conditions } = useConditions();

  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [marking, setMarking] = useState(false);

  // ── Reminders state ──
  const {
    fetchPlantOccurrences,
    markDone,
    markSkipped,
    snoozeToTomorrow,
    snoozeToNextWeek,
    createReminder,
  } = useReminders();
  const [plantOccurrences, setPlantOccurrences] = useState<ReminderOccurrence[]>([]);
  const [plantReminders, setPlantReminders] = useState<Reminder[]>([]);

  const reloadReminders = useCallback(async () => {
    if (!plant) return;
    const { occurrences, reminders: rems } = await fetchPlantOccurrences(plant.id);
    setPlantOccurrences(occurrences);
    setPlantReminders(rems);
  }, [plant, fetchPlantOccurrences]);

  useEffect(() => {
    reloadReminders();
  }, [reloadReminders]);

  // ── Care plan ──

  const carePlan = useCarePlan();
  /**
   * The one-time offer after saving an AI-identified plant. Held in
   * state so answering it dismisses it for good — re-showing it on every
   * visit would make it nag.
   */
  const [showCarePlanOffer, setShowCarePlanOffer] = useState(
    route.params?.offerCarePlan ?? false,
  );
  /**
   * The denser first-season watering, offered at the moment the plant
   * goes in — which is the first moment its planting date is known, and
   * so the first moment the window can be worked out at all.
   */
  const [pendingEstablishment, setPendingEstablishment] =
    useState<CreateReminderInput | null>(null);

  const handleGenerateCarePlan = useCallback(async () => {
    if (!plant) return;
    setShowCarePlanOffer(false);
    await carePlan.generate({
      plant,
      area,
      existingReminders: plantReminders,
      conditions,
    });
    await reloadReminders();
  }, [plant, area, plantReminders, conditions, carePlan, reloadReminders]);

  // ── Care profile refresh state ──
  const [refreshingCare, setRefreshingCare] = useState(false);
  const [careError, setCareError] = useState<string | null>(null);
  /**
   * Care text offered by a just-refreshed profile, held until the user
   * says whether to take it — the prose fields are theirs to edit, so a
   * refresh must not silently overwrite what they wrote.
   */
  const [offeredCareText, setOfferedCareText] = useState<{
    watering: string;
    light: string;
    otherCare: string;
  } | null>(null);

  // ── Area assignment modal state ──
  const [showAreaModal, setShowAreaModal] = useState(false);
  const [selectedAreaId, setSelectedAreaId] = useState<string | null>(null);
  const [savingArea, setSavingArea] = useState(false);
  const [areaError, setAreaError] = useState<string | null>(null);

  // ── Derived values ──

  const isPlanned = plant?.status === PlantStatus.PLANNED;

  const health = useMemo(
    () => (plant ? derivePlantHealth(plant) : null),
    [plant],
  );

  const healthCfg = health ? HEALTH_CONFIG[health] : null;

  const photoUri = useMemo(
    () => (plant?.photoUris?.length ? plant.photoUris[0] : null),
    [plant],
  );

  const lastCheckLabel = useMemo(() => {
    if (!plant?.updatedAt) return null;
    try {
      const d = new Date(plant.updatedAt);
      return d.toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return null;
    }
  }, [plant?.updatedAt]);

  // ── Handlers ──

  const handleBack = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handleAreaPress = useCallback(() => {
    if (plant?.areaId) {
      navigation.navigate('AreaDetail', { areaId: plant.areaId });
    }
  }, [navigation, plant?.areaId]);

  const handleAnalyze = useCallback(() => {
    if (plant) {
      navigation.navigate('Analysis', { plantId: plant.id });
    }
  }, [navigation, plant]);

  const handleEdit = useCallback(() => {
    if (plant) {
      navigation.navigate('AddPlant', {
        plantId: plant.id,
        status: plant.status,
        areaId: plant.areaId ?? undefined,
      });
    }
  }, [navigation, plant]);

  const handleAddAnotherPlant = useCallback(() => {
    navigation.navigate('MainTabs', { screen: 'Home', params: { mode: 'have' } });
  }, [navigation]);

  const handleShowAllPlants = useCallback(() => {
    navigation.navigate('MainTabs', { screen: 'MyPlants' });
  }, [navigation]);

  const handleMarkAsPlanted = useCallback(() => {
    setShowConfirmModal(true);
  }, []);

  /** Second half of the mark-planted flow, after any watering offer. */
  const promptForAreaIfNeeded = useCallback(() => {
    if (plant && !plant.areaId) {
      setSelectedAreaId(null);
      setAreaError(null);
      setShowAreaModal(true);
    }
  }, [plant]);

  const handleConfirmMarkAsPlanted = useCallback(async () => {
    if (!plant) return;
    setMarking(true);
    try {
      const plantedAt = new Date().toISOString();
      await editPlant(plant.id, { status: PlantStatus.EXISTING, plantedAt });
      setShowConfirmModal(false);

      // Now that there is a planting date, the establishment window can
      // be worked out. Built locally from the stored profile, so asking
      // costs nothing.
      const establishment = plant.care
        ? buildEstablishmentReminder(
            { id: plant.id, name: plant.name, plantedAt },
            plant.care.profile,
            isOutdoors(conditions),
          )
        : null;

      if (establishment) {
        setPendingEstablishment(establishment);
      } else {
        promptForAreaIfNeeded();
      }
    } catch (error) {
      console.error('[PlantDetail] Failed to mark as planted:', error);
    } finally {
      setMarking(false);
    }
  }, [plant, editPlant, conditions, promptForAreaIfNeeded]);

  const handleAcceptEstablishment = useCallback(async () => {
    if (!pendingEstablishment) return;
    await createReminder(pendingEstablishment);
    setPendingEstablishment(null);
    await reloadReminders();
    promptForAreaIfNeeded();
  }, [pendingEstablishment, createReminder, reloadReminders, promptForAreaIfNeeded]);

  const handleDeclineEstablishment = useCallback(() => {
    setPendingEstablishment(null);
    promptForAreaIfNeeded();
  }, [promptForAreaIfNeeded]);

  const handleCancelConfirm = useCallback(() => {
    setShowConfirmModal(false);
  }, []);

  // ── Care profile refresh ──

  /**
   * Re-fetch the profile for the conditions the user has *now*.
   *
   * Cache-first, so this is usually free — the common case is a plant
   * whose zone changed to one another plant already fetched.
   */
  const handleRefreshCare = useCallback(async () => {
    if (!plant?.care) return;
    setRefreshingCare(true);
    setCareError(null);
    try {
      const { profile } = await fetchPlantProfile(
        { identity: plant.care.profile.identity },
        conditions ?? undefined,
      );
      await editPlant(plant.id, { care: buildCareSnapshot(profile, conditions) });

      // The structured snapshot is replaced outright; the prose is only
      // offered, because the user may have edited it.
      const values = profileToFormValues(profile);
      setOfferedCareText({
        watering: values.watering,
        light: values.light,
        otherCare: values.otherCare,
      });
    } catch (error) {
      setCareError(
        describeSuggestionError(error, "Couldn't refresh the care profile. Try again."),
      );
    } finally {
      setRefreshingCare(false);
    }
  }, [plant, conditions, editPlant]);

  const handleAcceptCareText = useCallback(async () => {
    if (!plant || !offeredCareText) return;
    await editPlant(plant.id, offeredCareText);
    setOfferedCareText(null);
  }, [plant, offeredCareText, editPlant]);

  // ── Area assignment modal handlers ──

  const handleAreaContinue = useCallback(async () => {
    if (!plant) return;
    setAreaError(null);

    if (selectedAreaId) {
      setSavingArea(true);
      try {
        await editPlant(plant.id, { areaId: selectedAreaId });
        setShowAreaModal(false);
      } catch (error) {
        console.error('[PlantDetail] Failed to save area:', error);
        setAreaError('Something went wrong while saving this plant. Please try again.');
      } finally {
        setSavingArea(false);
      }
    } else {
      // No area selected — just close
      setShowAreaModal(false);
    }
  }, [plant, editPlant, selectedAreaId]);

  const handleAreaSkip = useCallback(() => {
    setShowAreaModal(false);
  }, []);

  // ── Loading state ──

  if (loading) {
    return (
      <Screen>
        <AppBar title="Plant Detail" onBack={handleBack} />
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </Screen>
    );
  }

  // ── Not found state ──

  if (!plant) {
    return (
      <Screen>
        <AppBar title="Plant Detail" onBack={handleBack} />
        <View style={styles.centered}>
          <Icon name="alert" size={48} color={colors.textMuted} />
          <Text
            style={[
              typography.h3,
              { color: colors.text, marginTop: spacing.md, textAlign: 'center' },
            ]}
          >
            Plant not found
          </Text>
          <Text
            style={[
              typography.body,
              { color: colors.textSecondary, marginTop: spacing.sm, textAlign: 'center' },
            ]}
          >
            This plant may have been removed.
          </Text>
        </View>
      </Screen>
    );
  }

  // ── Sections ──

  const renderHero = () => (
    <View
      style={[
        styles.heroContainer,
        {
          backgroundColor: colors.surfaceVariant,
          borderRadius: radii.xl,
          overflow: 'hidden',
        },
      ]}
    >
      {photoUri ? (
        <Image
          source={{ uri: photoUri }}
          style={styles.heroImage}
          resizeMode="cover"
        />
      ) : (
        <View style={styles.heroPlaceholder}>
          <Icon name="plant" size={64} color={colors.textMuted} />
        </View>
      )}
    </View>
  );

  const renderChips = () => (
    <View style={[styles.chipRow, { gap: spacing.sm, marginTop: spacing.md }]}>
      <Chip
        label={STATUS_LABEL[plant.status]}
        icon="plant"
        variant={plant.status === PlantStatus.EXISTING ? 'existing' : 'planned'}
        selected
      />
      {plant.quantityMode === 'multiple' && (
        <Chip
          label={plant.quantity != null ? `${plant.quantity} plants` : 'Multiple plants'}
          icon="leaf"
          variant="ok"
        />
      )}
      {plant.areaId && (
        <Chip
          label={area?.name ?? 'Unknown area'}
          icon="area"
          variant="primary"
          onPress={handleAreaPress}
        />
      )}
    </View>
  );

  const renderStatusSummary = () => {
    // Planned plants show a planned-specific summary instead of health chip
    if (isPlanned) {
      return (
        <Card style={{ marginTop: spacing.md }}>
          <View style={[styles.statusRow, { gap: spacing.sm }]}>
            <Icon name="info" size={20} color={colors.primary} />
            <Text style={[typography.body, { color: colors.textSecondary, flex: 1 }]}>
              Planned plant, not planted yet
            </Text>
          </View>
        </Card>
      );
    }

    // Existing plants show the health chip
    if (!healthCfg) return null;

    return (
      <Card style={{ marginTop: spacing.md }}>
        <View style={[styles.statusRow, { gap: spacing.sm }]}>
          <Chip
            label={healthCfg.label}
            variant={healthCfg.variant}
            icon={healthCfg.icon}
          />
          {lastCheckLabel && (
            <Text style={[typography.caption, { color: colors.textSecondary }]}>
              Last updated {lastCheckLabel}
            </Text>
          )}
        </View>
      </Card>
    );
  };

  const renderCareRow = (label: string, value: string, iconName: 'water' | 'sun' | 'leaf') => {
    if (!value.trim()) return null;

    return (
      <View style={[styles.careRow, { paddingVertical: spacing.sm }]}>
        <View style={[styles.careLabel, { gap: spacing.sm }]}>
          <Icon name={iconName} size={18} color={colors.primary} />
          <Text style={[typography.bodySmall, { color: colors.textSecondary, fontWeight: '500' }]}>
            {label}
          </Text>
        </View>
        <Text
          style={[
            typography.body,
            { color: colors.text, marginTop: spacing.xs },
          ]}
        >
          {value}
        </Text>
      </View>
    );
  };

  const renderCareEnvironment = () => {
    // A stored profile replaces the prose rows entirely — same
    // information, but with the qualifiers prose cannot carry. Plants
    // added by hand keep the rows below, unchanged.
    if (plant.care) {
      return (
        <>
          <PlantCareProfile
            snapshot={plant.care}
            outdoors={isOutdoors(conditions)}
            plantedAt={plant.plantedAt}
            stale={isSnapshotStale(plant.care, conditions)}
            onRefresh={handleRefreshCare}
            refreshing={refreshingCare}
          />
          {careError && (
            <Text
              style={[
                typography.bodySmall,
                { color: colors.statusError, marginTop: spacing.sm },
              ]}
            >
              {careError}
            </Text>
          )}
        </>
      );
    }

    const hasAnyCare =
      plant.watering.trim() || plant.light.trim() || plant.otherCare.trim();

    if (!hasAnyCare) return null;

    return (
      <Card style={{ marginTop: spacing.md }}>
        <Text
          style={[
            typography.h3,
            { color: colors.text, marginBottom: spacing.ms },
          ]}
        >
          Care & Environment
        </Text>

        {renderCareRow('Watering', plant.watering, 'water')}
        {renderCareRow('Light', plant.light, 'sun')}
        {renderCareRow('Other Care', plant.otherCare, 'leaf')}
      </Card>
    );
  };

  const renderNotes = () => {
    if (!plant.notes.trim()) return null;

    return (
      <Card style={{ marginTop: spacing.md }}>
        <Text
          style={[
            typography.h3,
            { color: colors.text, marginBottom: spacing.ms },
          ]}
        >
          Notes & Conditions
        </Text>
        <Text style={[typography.body, { color: colors.text, lineHeight: 22 }]}>
          {plant.notes}
        </Text>
      </Card>
    );
  };

  const handleAddReminder = useCallback(() => {
    if (!plant) return;
    navigation.navigate('ReminderForm', { plantId: plant.id });
  }, [navigation, plant]);

  const handleEditReminder = useCallback(
    (reminder: Reminder) => {
      navigation.navigate('ReminderForm', { plantId: plant?.id, reminder });
    },
    [navigation, plant],
  );

  const plantReminderMap = useMemo(
    () => new Map(plantReminders.map((r) => [r.id, r])),
    [plantReminders],
  );

  const renderRemindersSection = () => (
    <Card style={{ marginTop: spacing.md }}>
      <Text style={[typography.h3, { color: colors.text, marginBottom: spacing.ms }]}>
        Reminders
      </Text>

      {/* The plan takes up to a minute; the user waits here, not on a
          blocking screen. */}
      {carePlan.isGenerating && (
        <View style={[styles.inlineRow, { gap: spacing.sm, marginBottom: spacing.ms }]}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={[typography.bodySmall, { color: colors.primary, flex: 1 }]}>
            Planning care… this can take a minute.
          </Text>
        </View>
      )}

      {carePlan.error && (
        <View
          style={[
            styles.inlineRow,
            {
              backgroundColor: colors.statusErrorSoft,
              borderRadius: radii.md,
              padding: spacing.sm,
              marginBottom: spacing.ms,
              gap: spacing.sm,
            },
          ]}
        >
          <Icon name="alert" size={18} color={colors.statusError} />
          <Text style={[typography.bodySmall, { color: colors.statusError, flex: 1 }]}>
            {carePlan.error}
          </Text>
          <Button variant="text" label="Retry" onPress={handleGenerateCarePlan} />
        </View>
      )}

      {/* What the plan did, after the fact — the contract's summary,
          shown as a receipt rather than as a gate. */}
      {carePlan.receipt && (
        <View
          style={[
            {
              backgroundColor: colors.primarySoft,
              borderRadius: radii.md,
              padding: spacing.sm,
              marginBottom: spacing.ms,
            },
          ]}
        >
          <Text style={[typography.bodySmall, { color: colors.text }]}>
            {carePlan.receipt.summary}
          </Text>
          {/* A plan with no watering reminder reads as a bug unless it
              says why. */}
          {carePlan.receipt.suppressedReason && (
            <Text
              style={[
                typography.caption,
                { color: colors.textSecondary, marginTop: spacing.xs },
              ]}
            >
              No routine watering — {carePlan.receipt.suppressedReason.toLowerCase()}
            </Text>
          )}
          <Button variant="text" label="Got it" onPress={carePlan.dismissReceipt} />
        </View>
      )}

      {plantOccurrences.length === 0 ? (
        <Text style={[typography.body, { color: colors.textMuted }]}>
          No upcoming reminders for this plant.
        </Text>
      ) : (
        <View
          style={[
            {
              borderRadius: radii.lg,
              overflow: 'hidden',
              borderWidth: 1,
              borderColor: colors.border,
              marginBottom: spacing.sm,
            },
          ]}
        >
          {plantOccurrences.map((occ) => {
            const reminder = plantReminderMap.get(occ.reminder_id);
            if (!reminder) return null;
            return (
              <ReminderListItem
                key={occ.id}
                occurrence={occ}
                reminder={reminder}
                onDone={async (id) => {
                  await markDone(id);
                  const { occurrences: updated, reminders: rems } =
                    await fetchPlantOccurrences(plant!.id);
                  setPlantOccurrences(updated);
                  setPlantReminders(rems);
                }}
                onSkip={async (id) => {
                  await markSkipped(id);
                  const { occurrences: updated, reminders: rems } =
                    await fetchPlantOccurrences(plant!.id);
                  setPlantOccurrences(updated);
                  setPlantReminders(rems);
                }}
                onSnoozeToTomorrow={async (id) => {
                  await snoozeToTomorrow(id);
                  const { occurrences: updated, reminders: rems } =
                    await fetchPlantOccurrences(plant!.id);
                  setPlantOccurrences(updated);
                  setPlantReminders(rems);
                }}
                onSnoozeToNextWeek={async (id) => {
                  await snoozeToNextWeek(id);
                  const { occurrences: updated, reminders: rems } =
                    await fetchPlantOccurrences(plant!.id);
                  setPlantOccurrences(updated);
                  setPlantReminders(rems);
                }}
              />
            );
          })}
        </View>
      )}
      <View style={[styles.reminderActions, { gap: spacing.sm }]}>
        <Button
          variant="primary"
          label="Add reminder"
          icon="plus"
          onPress={handleAddReminder}
        />
        {/* Offered only where it can work — a plant with a stored
            profile — and only while there is nothing to conflict with.
            Once reminders exist they are managed by hand. */}
        {plant.care && plantReminders.length === 0 && !carePlan.isGenerating && (
          <View>
            <Button
              variant="secondary"
              label="Generate care plan"
              icon="premium"
              onPress={handleGenerateCarePlan}
            />
            <Text
              style={[
                typography.caption,
                { color: colors.textMuted, textAlign: 'center', marginTop: spacing.xs },
              ]}
            >
              Uses 1 AI check
            </Text>
          </View>
        )}
      </View>
    </Card>
  );

  const renderActions = () => (
    <View style={[styles.actionsContainer, { gap: spacing.sm, marginTop: spacing.lg }]}>
      {isPlanned && (
        <Button
          variant="primary"
          label="Mark as planted"
          icon="check"
          onPress={handleMarkAsPlanted}
        />
      )}
      <Button
        variant="secondary"
        label="Edit Plant"
        onPress={handleEdit}
      />
    </View>
  );

  // ── Sticky footer CTAs (context-aware) ──

  const renderBottomAction = () => (
    <View style={styles.footerRow}>
      <Button
        variant="text"
        label="Show all plants"
        onPress={handleShowAllPlants}
      />
      {justAdded ? (
        <Button
          variant="primary"
          label="Add another plant"
          icon="plus"
          onPress={handleAddAnotherPlant}
        />
      ) : (
        <Button
          variant="primary"
          label="Analyze with camera"
          icon="camera"
          onPress={handleAnalyze}
        />
      )}
    </View>
  );

  const renderConfirmModal = () => (
    <Modal
      visible={showConfirmModal}
      transparent
      animationType="fade"
      onRequestClose={handleCancelConfirm}
    >
      <TouchableOpacity
        style={styles.modalOverlay}
        activeOpacity={1}
        onPress={handleCancelConfirm}
      >
        <TouchableOpacity
          activeOpacity={1}
          style={[
            styles.modalContent,
            {
              backgroundColor: colors.surface,
              borderRadius: radii.xl,
              padding: spacing.xl,
              ...shadows.md,
            },
          ]}
        >
          <Icon name="plant" size={40} color={colors.primary} />
          <Text
            style={[
              typography.h2,
              { color: colors.text, marginTop: spacing.md, textAlign: 'center' },
            ]}
          >
            Mark this plant as planted?
          </Text>
          <Text
            style={[
              typography.body,
              {
                color: colors.textSecondary,
                marginTop: spacing.sm,
                textAlign: 'center',
                lineHeight: 22,
              },
            ]}
          >
            We'll mark it as existing from today.
          </Text>
          <View style={[styles.modalActions, { gap: spacing.sm, marginTop: spacing.lg }]}>
            <Button
              variant="primary"
              label={marking ? 'Marking…' : 'Mark as planted'}
              icon="check"
              onPress={handleConfirmMarkAsPlanted}
              disabled={marking}
            />
            <Button
              variant="secondary"
              label="Cancel"
              onPress={handleCancelConfirm}
              disabled={marking}
            />
          </View>
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );

  /**
   * A small two-button prompt. Used for the two moments that need a
   * decision but not a screen: the post-save care plan and the
   * establishment watering.
   */
  const renderPrompt = (options: {
    visible: boolean;
    icon: 'premium' | 'water';
    title: string;
    body: string;
    caption?: string;
    confirmLabel: string;
    onConfirm: () => void;
    onDismiss: () => void;
    dismissLabel: string;
  }) => (
    <Modal
      visible={options.visible}
      transparent
      animationType="fade"
      onRequestClose={options.onDismiss}
    >
      <View style={styles.modalOverlay}>
        <View
          style={[
            styles.modalContent,
            {
              backgroundColor: colors.surface,
              borderRadius: radii.xl,
              padding: spacing.xl,
              ...shadows.md,
            },
          ]}
        >
          <Icon name={options.icon} size={40} color={colors.primary} />
          <Text
            style={[
              typography.h2,
              { color: colors.text, marginTop: spacing.md, textAlign: 'center' },
            ]}
          >
            {options.title}
          </Text>
          <Text
            style={[
              typography.body,
              {
                color: colors.textSecondary,
                marginTop: spacing.sm,
                textAlign: 'center',
                lineHeight: 22,
              },
            ]}
          >
            {options.body}
          </Text>
          {options.caption && (
            <Text
              style={[
                typography.caption,
                { color: colors.textMuted, marginTop: spacing.sm, textAlign: 'center' },
              ]}
            >
              {options.caption}
            </Text>
          )}
          <View style={[styles.modalActions, { gap: spacing.sm, marginTop: spacing.lg }]}>
            <Button
              variant="primary"
              label={options.confirmLabel}
              icon="check"
              onPress={options.onConfirm}
            />
            <Button
              variant="secondary"
              label={options.dismissLabel}
              onPress={options.onDismiss}
            />
          </View>
        </View>
      </View>
    </Modal>
  );

  const renderCareTextModal = () => (
    <Modal
      visible={!!offeredCareText}
      transparent
      animationType="fade"
      onRequestClose={() => setOfferedCareText(null)}
    >
      <View style={styles.modalOverlay}>
        <View
          style={[
            styles.modalContent,
            {
              backgroundColor: colors.surface,
              borderRadius: radii.xl,
              padding: spacing.xl,
              ...shadows.md,
            },
          ]}
        >
          <Icon name="refresh" size={40} color={colors.primary} />
          <Text
            style={[
              typography.h2,
              { color: colors.text, marginTop: spacing.md, textAlign: 'center' },
            ]}
          >
            Update the care text too?
          </Text>
          <Text
            style={[
              typography.body,
              {
                color: colors.textSecondary,
                marginTop: spacing.sm,
                textAlign: 'center',
                lineHeight: 22,
              },
            ]}
          >
            The care details are up to date. Your own watering, light and care
            notes are unchanged unless you want them rewritten.
          </Text>
          <View style={[styles.modalActions, { gap: spacing.sm, marginTop: spacing.lg }]}>
            <Button
              variant="primary"
              label="Rewrite them"
              icon="check"
              onPress={handleAcceptCareText}
            />
            <Button
              variant="secondary"
              label="Keep mine"
              onPress={() => setOfferedCareText(null)}
            />
          </View>
        </View>
      </View>
    </Modal>
  );

  const renderAreaAssignmentModal = () => (
    <Modal
      visible={showAreaModal}
      transparent
      animationType="fade"
      onRequestClose={handleAreaSkip}
    >
      <TouchableOpacity
        style={styles.modalOverlay}
        activeOpacity={1}
        onPress={handleAreaSkip}
      >
        <TouchableOpacity
          activeOpacity={1}
          style={[
            styles.modalContent,
            {
              backgroundColor: colors.surface,
              borderRadius: radii.xl,
              padding: spacing.xl,
              ...shadows.md,
            },
          ]}
        >
          <Text
            style={[
              typography.h2,
              { color: colors.text, textAlign: 'center' },
            ]}
          >
            Assign area
          </Text>
          <Text
            style={[
              typography.body,
              {
                color: colors.textSecondary,
                marginTop: spacing.sm,
                textAlign: 'center',
                lineHeight: 22,
              },
            ]}
          >
            Do you want to assign an area to this plant? You can also skip this and do it later.
          </Text>

          {/* Area label */}
          <Text
            style={[
              typography.bodySmall,
              {
                color: colors.text,
                fontWeight: '500',
                marginTop: spacing.lg,
                marginBottom: spacing.sm,
              },
            ]}
          >
            Area
          </Text>

          {/* Area selection list */}
          <View
            style={[
              styles.areaPickerContainer,
              {
                borderColor: colors.border,
                borderRadius: radii.lg,
                backgroundColor: colors.surfaceVariant,
              },
            ]}
          >
            {areas.length === 0 ? (
              <Text
                style={[
                  typography.body,
                  {
                    color: colors.textMuted,
                    padding: spacing.md,
                    textAlign: 'center',
                  },
                ]}
              >
                No areas available
              </Text>
            ) : (
              <ScrollView
                style={styles.areaPickerScroll}
                nestedScrollEnabled
                showsVerticalScrollIndicator={false}
              >
                {areas.map((a) => {
                  const isSelected = selectedAreaId === a.id;
                  return (
                    <TouchableOpacity
                      key={a.id}
                      style={[
                        styles.areaPickerItem,
                        {
                          padding: spacing.ms,
                          borderBottomColor: colors.border,
                          backgroundColor: isSelected
                            ? colors.primarySoft
                            : 'transparent',
                        },
                      ]}
                      activeOpacity={0.7}
                      onPress={() =>
                        setSelectedAreaId(isSelected ? null : a.id)
                      }
                    >
                      <View
                        style={[
                          styles.areaRadio,
                          {
                            borderColor: isSelected
                              ? colors.primary
                              : colors.border,
                            backgroundColor: isSelected
                              ? colors.primary
                              : 'transparent',
                          },
                        ]}
                      >
                        {isSelected && (
                          <View style={styles.areaRadioInner} />
                        )}
                      </View>
                      <Text
                        style={[
                          typography.body,
                          {
                            color: colors.text,
                            marginLeft: spacing.sm,
                            flex: 1,
                          },
                        ]}
                        numberOfLines={1}
                      >
                        {a.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            )}
          </View>

          {/* Placeholder / helper text */}
          {!selectedAreaId && areas.length > 0 && (
            <Text
              style={[
                typography.caption,
                {
                  color: colors.textMuted,
                  marginTop: spacing.xs,
                },
              ]}
            >
              Select area (optional)
            </Text>
          )}
          <Text
            style={[
              typography.caption,
              {
                color: colors.textMuted,
                marginTop: spacing.xs,
              },
            ]}
          >
            You can leave this empty and set an area later.
          </Text>

          {/* Error message */}
          {areaError && (
            <Text
              style={[
                typography.bodySmall,
                {
                  color: colors.statusError,
                  marginTop: spacing.sm,
                  textAlign: 'center',
                },
              ]}
            >
              {areaError}
            </Text>
          )}

          {/* Actions — right-aligned with Skip for now on the left of Continue */}
          <View
            style={[
              styles.areaModalActions,
              { marginTop: spacing.lg, gap: spacing.sm },
            ]}
          >
            <Button
              variant="text"
              label="Skip for now"
              onPress={handleAreaSkip}
              disabled={savingArea}
            />
            <Button
              variant="primary"
              label={savingArea ? 'Saving…' : 'Continue'}
              onPress={handleAreaContinue}
              disabled={savingArea}
            />
          </View>
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );

  // ── Render ──

  return (
    <Screen bottomAction={renderBottomAction()}>
      <AppBar title={plant.name} onBack={handleBack} />
      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.scrollContent,
          {
            padding: spacing.screenPadding,
            paddingBottom: spacing.xxl,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {renderHero()}

        {plant.species ? (
          <Text
            style={[
              typography.bodySmall,
              { color: colors.textSecondary, marginTop: spacing.sm },
            ]}
          >
            {plant.species}
          </Text>
        ) : null}

        {renderChips()}

        {renderStatusSummary()}

        {renderCareEnvironment()}

        {renderNotes()}

        {renderRemindersSection()}

        {renderActions()}
      </ScrollView>

      {renderConfirmModal()}

      {/* Offered once, right after saving — the moment the user is
          thinking about this plant. */}
      {renderPrompt({
        visible: showCarePlanOffer && !!plant.care,
        icon: 'premium',
        title: 'Set up care reminders?',
        body:
          `We can turn ${plant.name}'s care details into a reminder ` +
          'schedule — watering, pruning and the seasonal jobs.',
        caption: 'Uses 1 AI check',
        confirmLabel: 'Set up',
        onConfirm: handleGenerateCarePlan,
        dismissLabel: 'Not now',
        onDismiss: () => setShowCarePlanOffer(false),
      })}

      {renderPrompt({
        visible: !!pendingEstablishment,
        icon: 'water',
        title: 'Water more often at first?',
        body:
          'A newly planted specimen needs watering more often until its ' +
          'roots reach out into the soil. We can add that for the first ' +
          'season only.',
        confirmLabel: 'Add it',
        onConfirm: handleAcceptEstablishment,
        dismissLabel: 'Skip',
        onDismiss: handleDeclineEstablishment,
      })}

      {renderCareTextModal()}
      {renderAreaAssignmentModal()}
    </Screen>
  );
};

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },

  // Hero
  heroContainer: {
    width: '100%',
    height: 220,
  },
  heroImage: {
    width: '100%',
    height: '100%',
  },
  heroPlaceholder: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },

  // Chips
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
  },

  // Status summary
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
  },

  // Care rows
  careRow: {
    // padding applied inline
  },
  inlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  reminderActions: {
    // gap applied inline
  },
  careLabel: {
    flexDirection: 'row',
    alignItems: 'center',
  },

  // Actions
  actionsContainer: {
    // gap applied inline
  },

  // Sticky footer
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    width: '100%',
  },

  // Confirmation modal
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  modalContent: {
    width: '100%',
    alignItems: 'center',
  },
  modalActions: {
    width: '100%',
  },

  // Area assignment modal
  areaPickerContainer: {
    width: '100%',
    borderWidth: 1,
    overflow: 'hidden',
  },
  areaPickerScroll: {
    maxHeight: 200,
  },
  areaPickerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  areaRadio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    justifyContent: 'center',
    alignItems: 'center',
  },
  areaRadioInner: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#FFFFFF',
  },
  areaModalActions: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
});
