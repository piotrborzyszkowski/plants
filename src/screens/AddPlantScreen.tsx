import React, { useState, useEffect, useRef, useMemo, useCallback, useLayoutEffect } from 'react';
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import {
  Screen,
  Card,
  Button,
  Chip,
  TextField,
  Icon,
  AuthGate,
  CareOverridesForm,
  PhotoPickerField,
} from '../components';
import { useData, useAreas, usePlant, useAuth, useSubscription, useConditions } from '../data';
import { usePlantCandidates, usePlantProfile } from '../hooks';
import { PlantStatus } from '../models';
import type {
  CareOverrides,
  CreatePlantInput,
  UpdatePlantInput,
  QuantityMode,
} from '../models';
import { environment } from '../config';
import {
  areaToPlacement,
  buildCareSnapshot,
  cadenceFromSpec,
  candidateToFormValues,
} from '../services';
import { persistPhoto } from '../storage';
import type { CandidateSummary } from '../api';
import type { RootStackScreenProps, CaptureData } from '../navigation/types';

type Props = RootStackScreenProps<'AddPlant'>;

/** Derive default PlantStatus from route params. */
function deriveStatus(captureData?: CaptureData, statusParam?: string): PlantStatus {
  if (captureData?.mode === 'have') return PlantStatus.EXISTING;
  if (captureData?.mode === 'want') return PlantStatus.PLANNED;
  if (statusParam === 'PLANNED') return PlantStatus.PLANNED;
  return PlantStatus.EXISTING;
}

export const AddPlantScreen: React.FC<Props> = ({ navigation, route }) => {
  const { colors, typography, spacing, radii, shadows } = useTheme();
  const insets = useSafeAreaInsets();
  const { addPlant, editPlant } = useData();
  const { areas } = useAreas();

  const captureData = route.params?.captureData;
  const statusParam = route.params?.status;
  const plantIdParam = route.params?.plantId;
  const candidateParam: CandidateSummary | undefined = route.params?.candidate;

  // Area can be supplied explicitly via route param (e.g. from AreaDetail)
  // or derived from the capture flow's targetAreaId (Want-plant prefill).
  const areaIdParam = route.params?.areaId
    ?? captureData?.targetAreaId
    ?? null;

  // When true, the area field is shown read-only (pre-set by caller, not editable).
  const areaLocked = route.params?.areaLocked ?? false;

  // ── Edit mode ──

  const isEditMode = !!plantIdParam;
  const { plant: existingPlant } = usePlant(plantIdParam);
  const editDataApplied = useRef(false);

  // Update header title for edit mode
  useLayoutEffect(() => {
    if (isEditMode) {
      navigation.setOptions({ title: 'Edit Plant' });
    }
  }, [navigation, isEditMode]);

  // ── AI Suggestions ──
  // When a suggestion is passed from the plant suggestions list, skip the AI
  // fetch and use it directly. Otherwise fall back to fetching suggestions
  // from captureData (existing behaviour for other entry points).
  //
  // The AI fetch is an API-backed operation, so it requires a signed-in
  // account — the screen is wrapped in <AuthGate> in that case, and the
  // fetch is held back until authentication completes.

  const { isAuthenticated } = useAuth();
  const { isSubscribed } = useSubscription();
  const { conditionsForArea } = useConditions();
  const canUseAi = isAuthenticated && isSubscribed;
  const needsAiFetch = !candidateParam && !!captureData && !plantIdParam;

  // The spot this plant is destined for, and the climate around it —
  // both go up with every AI call on this screen, so they are resolved
  // before the first of them.
  const targetArea = useMemo(
    () => areas.find((a) => a.id === areaIdParam) ?? null,
    [areas, areaIdParam],
  );
  const conditions = conditionsForArea(targetArea);

  // Phase one — only when the user arrived without having picked a card.
  const {
    candidates,
    isLoading: listLoading,
    error: listError,
    guidance,
  } = usePlantCandidates(
    needsAiFetch && canUseAi ? captureData : undefined,
    conditions,
  );
  const candidate = candidateParam ?? candidates[0];

  // Phase two — the full care profile for the one plant in play. This is
  // where watering cadence, pruning and container sizing come from; the
  // lean card above has none of it.
  // A profile answered for a shaded corner is not the answer for a
  // south-facing bed, so the placement goes up with the request when
  // the area has one.
  const targetPlacement = useMemo(
    () => areaToPlacement(targetArea?.conditions) ?? undefined,
    [targetArea],
  );

  const {
    profile,
    isLoading: profileLoading,
    error: profileError,
  } = usePlantProfile(canUseAi ? candidate : undefined, conditions, targetPlacement);

  const aiLoading = listLoading || profileLoading;
  const aiError = listError ?? profileError;
  const candidateApplied = useRef(false);
  const profileApplied = useRef(false);

  // ── Form state ──

  const [name, setName] = useState('');
  const [species, setSpecies] = useState('');
  const [status, setStatus] = useState<PlantStatus>(deriveStatus(captureData, statusParam));
  const [areaId, setAreaId] = useState<string | null>(areaIdParam);
  const [notes, setNotes] = useState(captureData?.textNote ?? '');
  // The user's own care, structured. Empty until they set something —
  // a fetched profile covers the rest.
  const [careOverrides, setCareOverrides] = useState<CareOverrides>({});
  /** Set on this screen; falls back to the capture flow's photo below. */
  const [pickedPhoto, setPickedPhoto] = useState<string | null>(null);
  const [showPhotoSheet, setShowPhotoSheet] = useState(false);
  const [showAreaPicker, setShowAreaPicker] = useState(false);
  const [quantityMode, setQuantityMode] = useState<QuantityMode>('single');
  const [quantityText, setQuantityText] = useState('');
  const [quantityError, setQuantityError] = useState('');

  // ── Prefill form with existing plant data in edit mode ──

  useEffect(() => {
    if (!existingPlant || editDataApplied.current) return;
    editDataApplied.current = true;

    setName(existingPlant.name);
    setSpecies(existingPlant.species);
    setStatus(existingPlant.status);
    setAreaId(existingPlant.areaId);
    setNotes(existingPlant.notes);
    setCareOverrides(existingPlant.careOverrides ?? {});
    setQuantityMode(existingPlant.quantityMode ?? 'single');
    setQuantityText(existingPlant.quantity != null ? String(existingPlant.quantity) : '');
  }, [existingPlant]);

  // Keep status and areaId in sync when route params change (navigate()
  // can reuse an existing screen instance without remounting it, so
  // the useState initializer above won't re-evaluate).
  // Skip these syncs in edit mode — the existing plant data takes precedence.
  useEffect(() => {
    if (!isEditMode) {
      setStatus(deriveStatus(captureData, statusParam));
    }
  }, [captureData, statusParam, isEditMode]);

  useEffect(() => {
    if (!isEditMode && areaIdParam) setAreaId(areaIdParam);
  }, [areaIdParam, isEditMode]);

  // ── Validation ──

  const [nameError, setNameError] = useState('');
  const [saving, setSaving] = useState(false);

  // ── Apply AI suggestions once they arrive ──

  // Two arrivals, in order: the lean candidate names the plant straight
  // away, then the profile fills in the care detail when it lands.
  useEffect(() => {
    if (!candidate || candidateApplied.current) return;
    candidateApplied.current = true;

    const values = candidateToFormValues(candidate);
    setName(values.name);
    setSpecies(values.species);
    // status is NOT overwritten — deriveStatus(captureData) is the single source of truth
    setNotes(values.notes);
  }, [candidate]);

  // The profile is stored whole; nothing is copied into the form. Care
  // fields left blank here mean "use the profile", which is what the
  // detail screen renders.
  useEffect(() => {
    if (!profile || profileApplied.current) return;
    profileApplied.current = true;
    setNotes(profile.summary);
  }, [profile]);

  // ── Derived ──

  const photoUri = pickedPhoto
    ?? captureData?.photo
    ?? (existingPlant?.photoUris?.length ? existingPlant.photoUris[0] : null);
  const audioUri = captureData?.audioNote
    ?? (existingPlant?.voiceNoteUris?.length ? existingPlant.voiceNoteUris[0] : null);

  const selectedArea = useMemo(
    () => (areaId ? areas.find((a) => a.id === areaId) ?? null : null),
    [areas, areaId],
  );

  const setting = conditions?.setting ?? 'indoor';

  /**
   * The profile's own answers, handed to the care form so its chips
   * start on the plan the plant already carries instead of blank.
   *
   * Shown, not copied: `careOverrides` stays empty until the user
   * disagrees with something, which is what "left blank means use the
   * profile" depends on. In edit mode the stored snapshot plays the
   * same part as a freshly fetched one.
   *
   * Only a band on the scale being offered is suggested — a profile's
   * outdoor `full_sun` has no chip to land on in an indoor list, and
   * highlighting nothing beats highlighting the wrong thing.
   */
  const suggestedCare = useMemo(() => {
    const source = profile ?? existingPlant?.care?.profile;
    if (!source) return undefined;
    return {
      watering: cadenceFromSpec(source.watering),
      light: (setting === 'outdoor' ? source.sun.outdoor : source.sun.indoor),
    };
  }, [profile, existingPlant, setting]);

  /**
   * The overrides worth storing.
   *
   * An empty note is not an override, and an object of nothing but
   * `undefined`s would make `derivePlantHealth` think care is known.
   * `undefined` when the user set nothing at all.
   */
  const cleanedOverrides = useMemo<CareOverrides | undefined>(() => {
    const note = careOverrides.note?.trim();
    const next: CareOverrides = {
      ...(careOverrides.watering ? { watering: careOverrides.watering } : {}),
      ...(careOverrides.light ? { light: careOverrides.light } : {}),
      ...(note ? { note } : {}),
    };
    return Object.keys(next).length ? next : undefined;
  }, [careOverrides]);

  // ── Handlers ──

  /** Parsed explicit quantity, or null if left empty / invalid / single mode. */
  const resolvedQuantity = (() => {
    if (quantityMode !== 'multiple') return null;
    const n = parseInt(quantityText.trim(), 10);
    if (isNaN(n)) return null;
    return n;
  })();

  const handleSave = useCallback(async () => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      setNameError('Plant name is required');
      return;
    }
    setNameError('');

    // Validate quantity when Multiple is selected and a number was entered.
    if (quantityMode === 'multiple' && quantityText.trim() !== '') {
      const n = parseInt(quantityText.trim(), 10);
      if (
        isNaN(n) ||
        !Number.isInteger(n) ||
        n < 2 ||
        n > environment.maxPlantQuantity
      ) {
        setQuantityError(
          `Enter a whole number between 2 and ${environment.maxPlantQuantity}, or leave empty.`,
        );
        return;
      }
    }
    setQuantityError('');
    setSaving(true);

    try {
      // Camera and picker URIs point into the OS cache, which either
      // platform may purge — copy anything we are about to store.
      const durablePhoto = photoUri ? await persistPhoto(photoUri) : null;
      if (isEditMode && plantIdParam) {
        // ── Edit existing plant ──
        const changes: UpdatePlantInput = {
          name: trimmedName,
          species: species.trim(),
          status,
          areaId,
          notes: notes.trim(),
          careOverrides: cleanedOverrides,
          quantityMode,
          quantity: resolvedQuantity,
        };

        await editPlant(plantIdParam, changes);
        navigation.goBack();
      } else {
        // ── Create new plant ──
        const input: CreatePlantInput = {
          name: trimmedName,
          species: species.trim(),
          status,
          areaId,
          notes: notes.trim(),
          careOverrides: cleanedOverrides,
          plantedAt: status === PlantStatus.EXISTING ? new Date().toISOString() : null,
          photoUris: durablePhoto ? [durablePhoto] : [],
          voiceNoteUris: audioUri ? [audioUri] : [],
          quantityMode,
          quantity: resolvedQuantity,
          // Keep the structured profile, not just the sentences it was
          // rendered into: the reminder schedule is built from fields
          // (winterFactor, establishmentWeeks) that prose cannot carry.
          ...(profile
            ? { care: buildCareSnapshot(profile, conditions, targetPlacement) }
            : {}),
          ...(profile?.identity ?? candidate?.identity
            ? { identity: profile?.identity ?? candidate?.identity }
            : {}),
        };

        const plant = await addPlant(input);
        navigation.replace('PlantDetail', {
          plantId: plant.id,
          justAdded: true,
          // The care plan needs the profile, so only offer it when one
          // was actually stored.
          offerCarePlan: !!profile,
        });
      }
    } catch (error) {
      console.error(`[AddPlant] ${isEditMode ? 'Update' : 'Save'} failed:`, error);
      setSaving(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, species, status, areaId, notes, cleanedOverrides, quantityMode, quantityText, resolvedQuantity, photoUri, audioUri, addPlant, editPlant, plantIdParam, isEditMode, navigation, profile, candidate, conditions, targetPlacement]);

  // ── Section: Photo & Name ──

  const renderPhotoSection = () => (
    <View style={[styles.photoRow, { gap: spacing.md }]}>
      {/* Tappable, so a plant added by hand can still have a photo —
          the capture flow is not the only way in. */}
      <TouchableOpacity
        style={[
          styles.photoContainer,
          {
            borderRadius: radii.lg,
            backgroundColor: colors.surfaceVariant,
            borderWidth: 1,
            borderColor: colors.border,
            borderStyle: photoUri ? 'solid' : 'dashed',
          },
        ]}
        onPress={() => setShowPhotoSheet(true)}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={photoUri ? 'Change plant photo' : 'Add a plant photo'}
      >
        {photoUri ? (
          <Image
            source={{ uri: photoUri }}
            style={[styles.photo, { borderRadius: radii.lg }]}
            resizeMode="cover"
          />
        ) : (
          <>
            <Icon name="camera" size={28} color={colors.primary} />
            <Text
              style={[typography.caption, { color: colors.primary, marginTop: 2 }]}
            >
              Photo
            </Text>
          </>
        )}
      </TouchableOpacity>

      <View style={styles.nameColumn}>
        <TextField
          label="Plant name *"
          placeholder="e.g. Monstera Deliciosa"
          value={name}
          onChangeText={(text) => {
            setName(text);
            if (nameError) setNameError('');
          }}
          error={nameError}
          autoFocus
        />
        <View style={{ height: spacing.sm }} />
        <TextField
          label="Species (optional)"
          placeholder="e.g. Monstera"
          value={species}
          onChangeText={setSpecies}
        />
      </View>
    </View>
  );

  // ── Section: Status ──

  const renderStatusSection = () => (
    <View style={[styles.section, { gap: spacing.sm }]}>
      <Text style={[typography.bodySmall, { color: colors.text, fontWeight: '500' }]}>
        Status
      </Text>
      <View style={[styles.chipRow, { gap: spacing.sm }]}>
        <Chip
          label="Existing"
          icon="plant"
          variant="existing"
          selected={status === PlantStatus.EXISTING}
          onPress={() => setStatus(PlantStatus.EXISTING)}
        />
        <Chip
          label="Planned"
          icon="leaf"
          variant="planned"
          selected={status === PlantStatus.PLANNED}
          onPress={() => setStatus(PlantStatus.PLANNED)}
        />
      </View>
    </View>
  );

  // ── Section: Area ──

  const renderAreaSection = () => (
    <View style={[styles.section, { gap: spacing.sm }]}>
      <Text style={[typography.bodySmall, { color: colors.text, fontWeight: '500' }]}>
        Area
      </Text>

      {areaLocked && selectedArea ? (
        /* Read-only: area was pre-set by the caller (e.g. "Add plant here" flow) */
        <View
          style={[
            styles.areaRow,
            {
              backgroundColor: colors.surfaceVariant,
              borderWidth: 1,
              borderColor: colors.border,
              borderRadius: radii.lg,
              paddingHorizontal: spacing.md,
              paddingVertical: spacing.ms,
            },
          ]}
        >
          <Icon name="area" size={20} color={colors.textSecondary} />
          <View style={{ flex: 1, marginLeft: spacing.sm }}>
            <Text
              style={[typography.body, { color: colors.text }]}
              numberOfLines={1}
            >
              {selectedArea.name}
            </Text>
            <Text
              style={[typography.caption, { color: colors.textMuted, marginTop: 2 }]}
            >
              This plant will be added to this area.
            </Text>
          </View>
        </View>
      ) : (
        <TouchableOpacity
          style={[
            styles.areaRow,
            {
              backgroundColor: colors.surface,
              borderWidth: 1,
              borderColor: colors.border,
              borderRadius: radii.lg,
              paddingHorizontal: spacing.md,
              paddingVertical: spacing.ms,
            },
          ]}
          onPress={() => setShowAreaPicker(!showAreaPicker)}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Select area"
        >
          <Icon name="area" size={20} color={colors.textSecondary} />
          <Text
            style={[
              typography.body,
              {
                color: selectedArea ? colors.text : colors.textMuted,
                flex: 1,
                marginLeft: spacing.sm,
              },
            ]}
            numberOfLines={1}
          >
            {selectedArea ? selectedArea.name : 'No area selected'}
          </Text>
          <Icon
            name={showAreaPicker ? 'back' : 'chevronRight'}
            size={18}
            color={colors.textMuted}
          />
        </TouchableOpacity>
      )}

      {!areaLocked && showAreaPicker && (
        <View
          style={[
            styles.areaPicker,
            {
              backgroundColor: colors.surface,
              borderWidth: 1,
              borderColor: colors.border,
              borderRadius: radii.lg,
              padding: spacing.ms,
              gap: spacing.sm,
            },
          ]}
        >
          <TouchableOpacity
            style={[
              styles.areaOption,
              {
                backgroundColor: !areaId ? colors.primarySoft : colors.surfaceVariant,
                borderRadius: radii.md,
                paddingHorizontal: spacing.md,
                paddingVertical: spacing.sm,
              },
            ]}
            onPress={() => {
              setAreaId(null);
              setShowAreaPicker(false);
            }}
            activeOpacity={0.7}
          >
            <Text
              style={[
                typography.bodySmall,
                { color: !areaId ? colors.primary : colors.textSecondary },
              ]}
            >
              No area
            </Text>
          </TouchableOpacity>

          {areas.map((area) => (
            <TouchableOpacity
              key={area.id}
              style={[
                styles.areaOption,
                {
                  backgroundColor:
                    areaId === area.id ? colors.primarySoft : colors.surfaceVariant,
                  borderRadius: radii.md,
                  paddingHorizontal: spacing.md,
                  paddingVertical: spacing.sm,
                },
              ]}
              onPress={() => {
                setAreaId(area.id);
                setShowAreaPicker(false);
              }}
              activeOpacity={0.7}
            >
              <Text
                style={[
                  typography.bodySmall,
                  {
                    color:
                      areaId === area.id ? colors.primary : colors.text,
                    fontWeight: areaId === area.id ? '600' : '400',
                  },
                ]}
                numberOfLines={1}
              >
                {area.name}
              </Text>
              {area.description ? (
                <Text
                  style={[
                    typography.caption,
                    { color: colors.textSecondary, marginTop: 2 },
                  ]}
                  numberOfLines={1}
                >
                  {area.description}
                </Text>
              ) : null}
            </TouchableOpacity>
          ))}

          {areas.length === 0 && (
            <Text style={[typography.caption, { color: colors.textMuted, textAlign: 'center' }]}>
              No areas created yet
            </Text>
          )}
        </View>
      )}
    </View>
  );

  // ── Section: Quantity ──

  const renderQuantitySection = () => (
    <View style={[styles.section, { gap: spacing.sm }]}>
      <Text style={[typography.bodySmall, { color: colors.text, fontWeight: '500' }]}>
        Quantity
      </Text>
      <View style={[styles.chipRow, { gap: spacing.sm }]}>
        <Chip
          label="Single plant"
          icon="plant"
          variant="default"
          selected={quantityMode === 'single'}
          onPress={() => {
            setQuantityMode('single');
            setQuantityText('');
            setQuantityError('');
          }}
        />
        <Chip
          label="Multiple plants"
          icon="leaf"
          variant="default"
          selected={quantityMode === 'multiple'}
          onPress={() => setQuantityMode('multiple')}
        />
      </View>

      {quantityMode === 'multiple' && (
        <TextField
          label="How many plants?"
          placeholder="Leave empty if you're not sure"
          value={quantityText}
          onChangeText={(text) => {
            setQuantityText(text.replace(/[^0-9]/g, ''));
            setQuantityError('');
          }}
          error={quantityError}
          keyboardType="number-pad"
        />
      )}
    </View>
  );

  // ── Section: Notes ──

  const renderNotesSection = () => (
    <View style={styles.section}>
      <TextField
        label="Notes & conditions"
        placeholder="Any notes about this plant…"
        value={notes}
        onChangeText={setNotes}
        multiline
        numberOfLines={3}
      />
    </View>
  );

  // ── Section: Maintenance ──

  const renderMaintenanceSection = () => (
    <Card style={{ marginTop: spacing.md }}>
      <Text
        style={[
          typography.bodySmall,
          { color: colors.text, fontWeight: '600', marginBottom: spacing.ms },
        ]}
      >
        Maintenance
      </Text>

      {/* A profile already covers all of this and the chips below show
          its answers, so the invitation is to correct them, not to
          retype them. */}
      {!!suggestedCare && (
        <Text
          style={[
            typography.caption,
            { color: colors.textSecondary, marginBottom: spacing.ms },
          ]}
        >
          Care details came with this plant. Change anything below that
          you would do differently.
        </Text>
      )}

      <CareOverridesForm
        value={careOverrides}
        onChange={setCareOverrides}
        setting={setting}
        suggested={suggestedCare}
      />
    </Card>
  );

  // ── Render ──

  const screenContent = (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: colors.bg }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 88 : 0}
    >
      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.scrollContent,
          {
            padding: spacing.screenPadding,
            // Clear the sticky bar, which now stands off the gesture bar.
            paddingBottom: spacing.xxl + 80 + insets.bottom,
          },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* AI suggestions loading banner */}
        {aiLoading && (
          <View
            style={[
              styles.aiBanner,
              {
                backgroundColor: colors.primarySoft,
                borderRadius: radii.lg,
                padding: spacing.ms,
                marginBottom: spacing.md,
              },
            ]}
          >
            <ActivityIndicator size="small" color={colors.primary} />
            <Text
              style={[
                typography.bodySmall,
                { color: colors.primary, marginLeft: spacing.sm },
              ]}
            >
              {profileLoading ? 'Getting care details…' : 'Finding matches…'}
            </Text>
          </View>
        )}

        {/* AI failed — say so. The form still works, just unfilled. */}
        {!!aiError && (
          <View
            style={[
              styles.aiBanner,
              {
                backgroundColor: colors.statusErrorSoft,
                borderRadius: radii.lg,
                padding: spacing.ms,
                marginBottom: spacing.md,
              },
            ]}
          >
            <Icon name="alert" size={18} color={colors.statusError} />
            <Text
              style={[
                typography.bodySmall,
                { color: colors.statusError, marginLeft: spacing.sm, flex: 1 },
              ]}
            >
              {aiError} You can still fill this in yourself.
            </Text>
          </View>
        )}

        {renderPhotoSection()}

        {/* Opened by the square above; renders nothing of its own until
            asked, so the form keeps its compact header row. */}
        {showPhotoSheet && (
          <PhotoPickerField
            value={null}
            onChange={(uri) => {
              setShowPhotoSheet(false);
              if (uri) setPickedPhoto(uri);
            }}
            label="Photo"
            autoOpen
            onDismiss={() => setShowPhotoSheet(false)}
          />
        )}

        {renderStatusSection()}

        {renderQuantitySection()}

        {renderAreaSection()}

        {renderNotesSection()}

        {renderMaintenanceSection()}

        {/* Voice note indicator */}
        {!!audioUri && (
          <View
            style={[
              styles.voiceNoteIndicator,
              {
                backgroundColor: colors.primarySoft,
                borderRadius: radii.lg,
                padding: spacing.ms,
                marginTop: spacing.md,
              },
            ]}
          >
            <Icon name="mic" size={18} color={colors.primary} />
            <Text
              style={[
                typography.bodySmall,
                { color: colors.primary, marginLeft: spacing.sm },
              ]}
            >
              Voice note attached
            </Text>
          </View>
        )}
      </ScrollView>

      {/* Sticky Save button */}
      <View
        style={[
          styles.bottomAction,
          {
            paddingHorizontal: spacing.screenPadding,
            paddingTop: spacing.ms,
            // This screen is always pushed, never a tab, so nothing
            // below covers the gesture bar for us — pad past it or the
            // button sits underneath the system navigation.
            paddingBottom: Math.max(insets.bottom, spacing.ms),
            backgroundColor: colors.bg,
            borderTopWidth: 1,
            borderTopColor: colors.border,
          },
        ]}
      >
        <Button
          variant="primary"
          label={saving ? 'Saving…' : isEditMode ? 'Update Plant' : 'Save Plant'}
          icon="check"
          onPress={handleSave}
          disabled={saving}
        />
      </View>
    </KeyboardAvoidingView>
  );

  // Entering via a capture flow triggers an AI fetch → require an account
  // (cancel backs out of the flow). Manual adds stay account-free.
  if (needsAiFetch) {
    return (
      <AuthGate
        reason="AI plant identification and suggestions are part of Plantera Premium."
        onCancel={() => navigation.goBack()}
      >
        {screenContent}
      </AuthGate>
    );
  }

  return screenContent;
};

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
  },

  // AI banner
  aiBanner: {
    flexDirection: 'row',
    alignItems: 'center',
  },

  // Photo & Name
  photoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  photoContainer: {
    width: 80,
    height: 80,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  photo: {
    width: '100%',
    height: '100%',
  },
  nameColumn: {
    flex: 1,
  },

  // Sections
  section: {
    marginTop: 16,
  },

  // Status
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },

  // Area
  areaRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  areaPicker: {
    // styles applied inline
  },
  areaOption: {
    // styles applied inline
  },

  // Voice note
  voiceNoteIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
  },

  // Bottom
  bottomAction: {
    width: '100%',
    alignItems: 'center',
  },
});
