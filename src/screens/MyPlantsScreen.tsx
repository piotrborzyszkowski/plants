import React, { useState, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  ActivityIndicator,
  Modal,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useTheme } from '../theme';
import {
  Screen,
  Card,
  Chip,
  Tabs,
  Button,
  Icon,
  TextField,
  AddPlantMethodSheet,
  AreaConditionsForm,
  PhotoPickerField,
} from '../components';
import type { AddPlantMethod } from '../components';
import { usePlants, useAreas, useData, useConditions } from '../data';
import {
  PlantHealth,
  PlantStatus,
  derivePlantHealth,
  LOCATION_LABELS,
  LOCATION_SETTINGS,
} from '../models';
import type { AreaConditions, LocationKind, Plant } from '../models';
import type { MainTabScreenProps } from '../navigation/types';

/** The places an area can belong to, in the order they are offered. */
const PLACES: LocationKind[] = ['garden', 'home'];

type Props = MainTabScreenProps<'MyPlants'>;

// ── Health chip mapping ──────────────────────────────────────────

const HEALTH_CONFIG: Record<
  PlantHealth,
  { label: string; variant: 'ok' | 'warn' | 'error'; icon: 'leaf' | 'alert' }
> = {
  [PlantHealth.HEALTHY]: { label: 'Healthy', variant: 'ok', icon: 'leaf' },
  [PlantHealth.ATTENTION]: { label: 'Attention', variant: 'warn', icon: 'alert' },
  [PlantHealth.CRITICAL]: { label: 'Critical', variant: 'error', icon: 'alert' },
};

// ── Section header ───────────────────────────────────────────────

const SectionHeader: React.FC<{
  title: string;
  count: number;
  colors: any;
  typography: any;
  spacing: any;
}> = ({ title, count, colors, typography, spacing }) => (
  <View
    style={{
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: spacing.sm,
    }}
  >
    <Text style={[typography.h2, { color: colors.text }]}>{title}</Text>
    <Text style={[typography.body, { color: colors.textSecondary }]}>
      {count}
    </Text>
  </View>
);

// ── Main screen ──────────────────────────────────────────────────

export const MyPlantsScreen: React.FC<Props> = ({ navigation }) => {
  const { colors, typography, spacing, radii } = useTheme();
  const { plants, loading } = usePlants();
  const { areas } = useAreas();
  const { addArea } = useData();
  const { locationFor } = useConditions();
  const [activeTab, setActiveTab] = useState<'plants' | 'areas'>('plants');

  // ── Add Plant method sheet state ──
  const [showMethodSheet, setShowMethodSheet] = useState(false);

  // ── Add Area modal state ──
  const [showAddAreaModal, setShowAddAreaModal] = useState(false);
  /** The sheet stepped aside to describe a place, and is owed a return. */
  const [resumeAddArea, setResumeAddArea] = useState(false);
  const [newAreaName, setNewAreaName] = useState('');
  const [newAreaDescription, setNewAreaDescription] = useState('');
  /**
   * Which of the user's places this area is in — the first thing asked,
   * because it settles the setting *and* which climate every suggestion
   * for the area will be answered against.
   */
  const [newAreaKind, setNewAreaKind] = useState<LocationKind>('garden');
  /**
   * Structured facts about the spot. Its `setting` is owned by the place
   * chosen above rather than by a toggle of its own — a garden area is
   * outdoors by definition, and two controls saying the same thing is
   * two controls that can disagree.
   */
  const [newAreaConditions, setNewAreaConditions] = useState<AreaConditions>({
    setting: 'outdoor',
  });
  /** Optional, and worth having: it becomes the photo we send with
      suggestions for this spot. */
  const [newAreaPhoto, setNewAreaPhoto] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Build a quick lookup for area names (O(1) per plant).
  const areaNameMap = useMemo(
    () => new Map(areas.map((a) => [a.id, a.name])),
    [areas],
  );

  // Build a lookup for plant counts per area.
  const plantCountByArea = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of plants) {
      if (p.areaId) {
        counts.set(p.areaId, (counts.get(p.areaId) ?? 0) + 1);
      }
    }
    return counts;
  }, [plants]);

  // Partition plants by status.
  const existingPlants = useMemo(
    () => plants.filter((p) => p.status === PlantStatus.EXISTING),
    [plants],
  );
  const plannedPlants = useMemo(
    () => plants.filter((p) => p.status === PlantStatus.PLANNED),
    [plants],
  );

  /** Resolve the area label for a plant, with a readable fallback. */
  const areaLabel = useCallback(
    (plant: Plant): string => {
      if (!plant.areaId) return 'No area yet';
      return areaNameMap.get(plant.areaId) ?? 'Unknown area';
    },
    [areaNameMap],
  );

  // ── Handlers ──

  const handlePlantPress = useCallback(
    (plantId: string) => {
      navigation.navigate('PlantDetail', { plantId });
    },
    [navigation],
  );

  const handleViewAreas = useCallback(() => {
    setActiveTab('areas');
  }, []);

  const handleAddPlant = useCallback(() => {
    setShowMethodSheet(true);
  }, []);

  const handleMethodSelect = useCallback(
    (method: AddPlantMethod) => {
      switch (method) {
        case 'camera':
          navigation.navigate('MainTabs', { screen: 'Home' });
          break;
        case 'voice':
          navigation.navigate('VoiceCapture');
          break;
        case 'manual':
          navigation.navigate('AddPlant');
          break;
      }
    },
    [navigation],
  );

  const handleAreaPress = useCallback(
    (areaId: string) => {
      navigation.navigate('AreaDetail', { areaId });
    },
    [navigation],
  );

  const handleOpenAddArea = useCallback(() => {
    setNewAreaName('');
    setNewAreaDescription('');
    setNewAreaKind('garden');
    setNewAreaConditions({ setting: 'outdoor' });
    setNewAreaPhoto(null);
    setShowAddAreaModal(true);
  }, []);

  const handleCloseAddArea = useCallback(() => {
    setShowAddAreaModal(false);
    setNewAreaName('');
    setNewAreaDescription('');
    setNewAreaKind('garden');
    setNewAreaConditions({ setting: 'outdoor' });
    setNewAreaPhoto(null);
  }, []);

  /**
   * Leave to describe the place, and come back to the half-filled sheet.
   *
   * The sheet has to be dismissed rather than merely covered: a native
   * `Modal` renders above the navigator, so a screen pushed underneath
   * one is invisible. The draft is deliberately *not* cleared — the user
   * is stepping out to answer a question this form asked, and coming
   * back to an empty form would be a punishment for doing so.
   */
  const handleDescribePlace = useCallback(() => {
    setShowAddAreaModal(false);
    setResumeAddArea(true);
    navigation.navigate('Conditions', { kind: newAreaKind });
  }, [navigation, newAreaKind]);

  // Reopen on the way back. Focus is the signal rather than a navigation
  // callback, because the user may also leave the conditions screen with
  // the system back gesture.
  useFocusEffect(
    useCallback(() => {
      if (!resumeAddArea) return;
      setResumeAddArea(false);
      setShowAddAreaModal(true);
    }, [resumeAddArea]),
  );

  /**
   * Choosing the place sets the area's setting with it, and clears the
   * answers that belonged to the other one — aspect means nothing on a
   * windowsill, and window distance means nothing in a border.
   */
  const handleSelectPlace = useCallback((kind: LocationKind) => {
    setNewAreaKind(kind);
    setNewAreaConditions((prev) => {
      const setting = LOCATION_SETTINGS[kind];
      if (prev.setting === setting) return prev;
      return { setting, ...(prev.directSunHours != null
        ? { directSunHours: prev.directSunHours }
        : {}) };
    });
  }, []);

  const handleSaveArea = useCallback(async () => {
    const trimmedName = newAreaName.trim();
    if (!trimmedName) return;

    setSaving(true);
    try {
      await addArea({
        name: trimmedName,
        description: newAreaDescription.trim(),
        photoUri: newAreaPhoto,
        conditions: newAreaConditions,
        // Only when the place exists. An area saved before its place is
        // described is not broken — it resolves by matching its setting
        // once the garden or home is set up.
        ...(locationFor(newAreaKind)
          ? { locationId: locationFor(newAreaKind)!.id }
          : {}),
      });
      handleCloseAddArea();
    } catch (error) {
      console.error('[MyPlantsScreen] Failed to create area:', error);
    } finally {
      setSaving(false);
    }
  }, [
    newAreaName,
    newAreaDescription,
    newAreaConditions,
    newAreaKind,
    newAreaPhoto,
    locationFor,
    addArea,
    handleCloseAddArea,
  ]);

  // ── Render: Existing plant card (with health chip) ──

  const renderExistingPlantCard = (item: Plant) => {
    const health = derivePlantHealth(item);
    const chipCfg = HEALTH_CONFIG[health];

    return (
      <Card
        key={item.id}
        onPress={() => handlePlantPress(item.id)}
        style={{ marginBottom: spacing.sm }}
      >
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <View style={{ flex: 1, marginRight: spacing.sm }}>
            <Text
              style={[typography.h3, { color: colors.text }]}
              numberOfLines={1}
            >
              {item.name}
            </Text>
            <Text
              style={[
                typography.bodySmall,
                { color: colors.textSecondary, marginTop: spacing.xs },
              ]}
              numberOfLines={1}
            >
              {areaLabel(item)}
            </Text>
            {item.quantityMode === 'multiple' && (
              <Text
                style={[
                  typography.caption,
                  { color: colors.primary, marginTop: spacing.xs },
                ]}
              >
                {item.quantity != null ? `${item.quantity} plants` : 'Multiple plants'}
              </Text>
            )}
          </View>

          <Chip
            label={chipCfg.label}
            variant={chipCfg.variant}
            icon={chipCfg.icon}
          />
        </View>
      </Card>
    );
  };

  // ── Render: Planned plant card (NO health chip) ──

  const renderPlannedPlantCard = (item: Plant) => (
    <Card
      key={item.id}
      onPress={() => handlePlantPress(item.id)}
      style={{ marginBottom: spacing.sm }}
    >
      <View style={{ flex: 1 }}>
        <Text
          style={[typography.h3, { color: colors.text }]}
          numberOfLines={1}
        >
          {item.name}
        </Text>
        <Text
          style={[
            typography.bodySmall,
            { color: colors.textMuted, marginTop: spacing.xs },
          ]}
          numberOfLines={1}
        >
          {item.areaId ? areaLabel(item) : 'Planned'}
        </Text>
        {item.quantityMode === 'multiple' && (
          <Text
            style={[
              typography.caption,
              { color: colors.primary, marginTop: spacing.xs },
            ]}
          >
            {item.quantity != null ? `${item.quantity} plants` : 'Multiple plants'}
          </Text>
        )}
      </View>
    </Card>
  );

  // ── Render: Full empty state (no plants at all) ──

  const renderFullEmptyState = () => (
    <View
      style={{
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        paddingTop: spacing.xxl,
      }}
    >
      <Icon name="plant" size={64} color={colors.textMuted} />
      <Text
        style={[
          typography.h2,
          { color: colors.text, marginTop: spacing.lg, textAlign: 'center' },
        ]}
      >
        No plants yet
      </Text>
      <Text
        style={[
          typography.body,
          {
            color: colors.textSecondary,
            marginTop: spacing.sm,
            textAlign: 'center',
            paddingHorizontal: spacing.xl,
          },
        ]}
      >
        Capture or add your first plant to get started.
      </Text>
      <View style={{ marginTop: spacing.lg }}>
        <Button
          variant="primary"
          label="Add first plant"
          icon="plus"
          onPress={handleAddPlant}
        />
      </View>
    </View>
  );

  // ── Render: Planned section empty state ──

  const renderPlannedEmptyState = () => (
    <Text
      style={[
        typography.body,
        {
          color: colors.textMuted,
          marginTop: spacing.xs,
        },
      ]}
    >
      Add plants you're planning to get so you don't forget about them.
    </Text>
  );

  // ── Render: Area card ──

  const renderAreaCard = (area: { id: string; name: string; description: string }) => {
    const count = plantCountByArea.get(area.id) ?? 0;

    return (
      <Card
        key={area.id}
        onPress={() => handleAreaPress(area.id)}
        style={{ marginBottom: spacing.sm }}
      >
        <Text
          style={[typography.h3, { color: colors.text }]}
          numberOfLines={1}
        >
          {area.name}
        </Text>

        {area.description.length > 0 && (
          <Text
            style={[
              typography.bodySmall,
              { color: colors.textSecondary, marginTop: spacing.xs },
            ]}
            numberOfLines={2}
          >
            {area.description}
          </Text>
        )}

        <Text
          style={[
            typography.caption,
            { color: colors.textMuted, marginTop: spacing.xs },
          ]}
        >
          {count} plant{count !== 1 ? 's' : ''}
        </Text>
      </Card>
    );
  };

  // ── Render: Areas tab — empty state ──

  const renderAreasEmptyState = () => (
    <View
      style={{
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        paddingTop: spacing.xxl,
      }}
    >
      <Icon name="area" size={64} color={colors.textMuted} />
      <Text
        style={[
          typography.h2,
          { color: colors.text, marginTop: spacing.lg, textAlign: 'center' },
        ]}
      >
        No areas yet
      </Text>
      <Text
        style={[
          typography.body,
          {
            color: colors.textSecondary,
            marginTop: spacing.sm,
            textAlign: 'center',
            paddingHorizontal: spacing.xl,
          },
        ]}
      >
        Add the spots where your plants live.
      </Text>
      <View style={{ marginTop: spacing.lg }}>
        <Button
          variant="primary"
          label="Add first area"
          icon="plus"
          onPress={handleOpenAddArea}
        />
      </View>
    </View>
  );

  // ── Render: Areas tab — list ──

  const renderAreasTab = () => {
    if (areas.length === 0) {
      return renderAreasEmptyState();
    }

    return (
      <>
        {areas.map(renderAreaCard)}

        {/* Add area CTA */}
        <View style={{ marginTop: spacing.md, marginBottom: spacing.lg }}>
          <Button
            variant="secondary"
            label="Add area"
            icon="plus"
            onPress={handleOpenAddArea}
          />
        </View>
      </>
    );
  };

  // ── Render: Add Area modal ──

  const renderAddAreaModal = () => (
    <Modal
      visible={showAddAreaModal}
      animationType="slide"
      transparent
      onRequestClose={handleCloseAddArea}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
      >
        <TouchableOpacity
          style={{
            flex: 1,
            backgroundColor: colors.overlay,
            justifyContent: 'flex-end',
          }}
          activeOpacity={1}
          onPress={handleCloseAddArea}
        >
          <TouchableOpacity
            activeOpacity={1}
            onPress={() => {}}
            style={{
              backgroundColor: colors.surface,
              borderTopLeftRadius: radii.xl,
              borderTopRightRadius: radii.xl,
              paddingTop: spacing.lg,
              // Tall enough to be worth opening, short enough that the
              // sheet still reads as a sheet.
              maxHeight: '90%',
            }}
          >
            {/* Handle indicator */}
            <View
              style={{
                alignSelf: 'center',
                width: 40,
                height: 4,
                borderRadius: 2,
                backgroundColor: colors.border,
                marginBottom: spacing.lg,
              }}
            />

            {/* The body scrolls: with a photo row and a compass rose in
                it, the form is taller than a phone screen. */}
            <ScrollView
              contentContainerStyle={{
                paddingHorizontal: spacing.lg,
                paddingBottom: spacing.xxl,
              }}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >

            <Text
              style={[
                typography.h2,
                { color: colors.text, marginBottom: spacing.lg },
              ]}
            >
              New area
            </Text>

            {/* Asked first, because it settles the setting and the
                climate the area is judged against. */}
            <Text
              style={[
                typography.bodySmall,
                { color: colors.text, fontWeight: '500', marginBottom: spacing.sm },
              ]}
            >
              Which place is it in?
            </Text>
            <View
              style={{
                flexDirection: 'row',
                flexWrap: 'wrap',
                gap: spacing.sm,
              }}
            >
              {PLACES.map((kind) => (
                <Chip
                  key={kind}
                  label={LOCATION_LABELS[kind]}
                  icon={kind === 'garden' ? 'sun' : 'area'}
                  selected={newAreaKind === kind}
                  onPress={() => handleSelectPlace(kind)}
                />
              ))}
            </View>

            {/* The place has never been described. The area can still be
                saved — it will resolve by its setting later — but the
                offer to describe it now is what makes hardiness advice
                possible at all. */}
            {!locationFor(newAreaKind) && (
              <View
                style={{
                  marginTop: spacing.sm,
                  padding: spacing.md,
                  borderRadius: radii.lg,
                  backgroundColor: colors.primarySoft,
                }}
              >
                <Text style={[typography.caption, { color: colors.text }]}>
                  We don't know your {LOCATION_LABELS[newAreaKind].toLowerCase()} yet
                  — telling us where it is makes every suggestion for this area
                  better.
                </Text>
                <View style={{ marginTop: spacing.sm, alignSelf: 'flex-start' }}>
                  <Button
                    variant="secondary"
                    size="sm"
                    label={`Describe my ${LOCATION_LABELS[newAreaKind].toLowerCase()}`}
                    onPress={handleDescribePlace}
                  />
                </View>
              </View>
            )}

            <View style={{ height: spacing.md }} />

            <TextField
              label="Name"
              placeholder={
                newAreaKind === 'garden' ? 'e.g. Front border' : 'e.g. Living room'
              }
              value={newAreaName}
              onChangeText={setNewAreaName}
              autoFocus
            />

            <View style={{ height: spacing.md }} />

            <TextField
              label="Description"
              placeholder="e.g. Sunny corner by the shed"
              value={newAreaDescription}
              onChangeText={setNewAreaDescription}
              multiline
              numberOfLines={2}
            />

            <View style={{ height: spacing.md }} />

            <PhotoPickerField
              value={newAreaPhoto}
              onChange={setNewAreaPhoto}
              label="Add a photo of the spot"
              hint="Optional — we can use it when suggesting plants."
            />

            <View style={{ height: spacing.md }} />

            {/* Facts about the spot, not about this search — collected
                once here and sent with every suggestion for the area.
                The setting is already settled by the place above. */}
            <AreaConditionsForm
              value={newAreaConditions}
              onChange={setNewAreaConditions}
              hideSetting
            />

            <View style={{ height: spacing.lg }} />

            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'flex-end',
                gap: spacing.sm,
              }}
            >
              <Button
                variant="text"
                label="Cancel"
                onPress={handleCloseAddArea}
                disabled={saving}
              />
              <Button
                variant="primary"
                label={saving ? 'Saving…' : 'Save'}
                onPress={handleSaveArea}
                disabled={newAreaName.trim().length === 0 || saving}
              />
            </View>
            </ScrollView>
          </TouchableOpacity>
        </TouchableOpacity>
      </KeyboardAvoidingView>
    </Modal>
  );

  // ── Render: Plants tab content ──

  const renderPlantsTab = () => {
    if (loading) {
      return (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', paddingTop: spacing.xxl }}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      );
    }

    // Both sections are empty — show the original full empty state.
    if (plants.length === 0) {
      return renderFullEmptyState();
    }

    return (
      <>
        {/* ── Existing plants section ── */}
        <SectionHeader
          title="Existing"
          count={existingPlants.length}
          colors={colors}
          typography={typography}
          spacing={spacing}
        />
        {existingPlants.length > 0
          ? existingPlants.map(renderExistingPlantCard)
          : (
            <Text
              style={[
                typography.body,
                { color: colors.textMuted, marginTop: spacing.xs },
              ]}
            >
              No existing plants yet.
            </Text>
          )}

        {/* ── Spacer between sections ── */}
        <View style={{ height: spacing.lg }} />

        {/* ── Planned plants section ── */}
        <SectionHeader
          title="Planned"
          count={plannedPlants.length}
          colors={colors}
          typography={typography}
          spacing={spacing}
        />
        {plannedPlants.length > 0
          ? plannedPlants.map(renderPlannedPlantCard)
          : renderPlannedEmptyState()}

        {/* ── View Areas footer ── */}
        <View style={{ marginTop: spacing.md, marginBottom: spacing.lg }}>
          <Button variant="secondary" label="View Areas →" onPress={handleViewAreas} />
        </View>
      </>
    );
  };

  // ── Main render ──

  // No AppBar here — the big "My Plants" heading is the header, so the
  // screen itself has to clear the status bar.
  return (
    <Screen scroll statusBarInset>
      <View style={{ paddingTop: spacing.xl }}>
        {/* Header */}
        <Text style={[typography.h1, { color: colors.text, marginBottom: spacing.sm }]}>
          My Plants
        </Text>
        <Text
          style={[
            typography.bodySmall,
            { color: colors.textSecondary, marginBottom: spacing.lg },
          ]}
        >
          {plants.length} plant{plants.length !== 1 ? 's' : ''}
        </Text>

        {/* Segmented control */}
        <Tabs
          tabs={[
            { key: 'plants', label: 'Plants' },
            { key: 'areas', label: 'Areas' },
          ]}
          activeKey={activeTab}
          onChange={(key) => setActiveTab(key as 'plants' | 'areas')}
        />

        <View style={{ height: spacing.lg }} />

        {/* Tab content */}
        {activeTab === 'plants' ? renderPlantsTab() : renderAreasTab()}
      </View>

      {/* Add Area modal */}
      {renderAddAreaModal()}

      {/* Add Plant method chooser */}
      <AddPlantMethodSheet
        visible={showMethodSheet}
        onClose={() => setShowMethodSheet(false)}
        onSelect={handleMethodSelect}
      />
    </Screen>
  );
};
