import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, ActivityIndicator, StyleSheet } from 'react-native';
import { useTheme } from '../theme';
import {
  Screen,
  AppBar,
  Card,
  Button,
  Chip,
  TextField,
  Icon,
  RefinementQuestions,
} from '../components';
import { useConditions } from '../data';
import { useLocationInterpreter } from '../hooks';
import { LOCATION_LABELS, LOCATION_SETTINGS } from '../models';
import type { LocationKind } from '../models';
import type {
  ClimateZone,
  Drainage,
  HumidityLevel,
  LocalConditions,
  SoilPhBand,
  SoilTexture,
  TemperatureRegime,
} from '../api';
import type { RootStackScreenProps } from '../navigation/types';

type Props = RootStackScreenProps<'Conditions'>;

const HUMIDITY_OPTIONS: Array<{ value: HumidityLevel; label: string }> = [
  { value: 'dry', label: 'Dry (under 40%)' },
  { value: 'average', label: 'Average (40–60%)' },
  { value: 'humid', label: 'Humid (over 60%)' },
];

/**
 * How warm the place is kept. `unheated` is the one that matters most:
 * a conservatory, porch or garage is indoors and still gets cold enough
 * in winter to kill things a heated room would keep alive.
 */
const REGIME_OPTIONS: Array<{ value: TemperatureRegime; label: string }> = [
  { value: 'heated', label: 'Heated' },
  { value: 'cool', label: 'Cool' },
  { value: 'unheated', label: 'Unheated' },
];

const WIND_OPTIONS: Array<{
  value: NonNullable<LocalConditions['outdoor']>['windExposure'];
  label: string;
}> = [
  { value: 'sheltered', label: 'Sheltered' },
  { value: 'normal', label: 'Normal' },
  { value: 'windy', label: 'Windy' },
];

const SOIL_OPTIONS: Array<{ value: SoilTexture; label: string }> = [
  { value: 'sandy', label: 'Sandy' },
  { value: 'loam', label: 'Loam' },
  { value: 'clay', label: 'Clay' },
  { value: 'chalky', label: 'Chalky' },
  { value: 'peaty', label: 'Peaty' },
];

const PH_OPTIONS: Array<{ value: SoilPhBand | 'unknown'; label: string }> = [
  { value: 'acidic', label: 'Acidic' },
  { value: 'neutral', label: 'Neutral' },
  { value: 'alkaline', label: 'Alkaline' },
  // A real answer, and the honest one for most people — sending it
  // beats omitting the field.
  { value: 'unknown', label: "Don't know" },
];

const DRAINAGE_OPTIONS: Array<{ value: Drainage; label: string }> = [
  { value: 'free_draining', label: 'Free-draining' },
  { value: 'average', label: 'Average' },
  { value: 'slow', label: 'Slow' },
  { value: 'waterlogged', label: 'Waterlogged' },
];

const ZONE_SYSTEMS: Array<{ value: ClimateZone['system']; label: string }> = [
  { value: 'USDA', label: 'USDA' },
  { value: 'RHS', label: 'RHS' },
  { value: 'other', label: 'Other' },
];

/** The words each place is described in. */
const COPY: Record<
  LocationKind,
  { title: string; prompt: string; hint: string; placeholder: string; banner: string }
> = {
  garden: {
    title: 'Your garden',
    prompt: 'Tell us about your garden',
    hint: 'Where do you live? A region or the nearest town is enough — please don’t give your address or anything personal.',
    placeholder: 'e.g. coastal California — a windy south-facing slope',
    banner:
      'Your region is what decides whether a plant survives your winter — it is the single most useful thing you can tell us.',
  },
  home: {
    title: 'Your home',
    prompt: 'Tell us about your home',
    hint: 'How warm and how humid is it, and roughly where do you live? A region is enough — please don’t give your address or anything personal.',
    placeholder: 'e.g. a warm, dry flat in coastal California',
    banner:
      'Indoors, humidity and warmth decide what thrives — and your region still sets day length and when the seasons turn.',
  },
};

/** Which part of the conversation the screen is showing. */
type Step = 'describe' | 'questions' | 'confirm' | 'edit';

/**
 * Where one of the user's places is, and what it is like.
 *
 * Opened *for* a place — the garden or the home — so the indoor/outdoor
 * question never has to be asked: the kind fixes the setting, and with
 * it which branch of `LocalConditions` this screen can produce. That is
 * what makes branch exclusivity structural here rather than a rule the
 * form has to remember.
 *
 * Collected as **one sentence**, not a form. `interpret-location` turns
 * "coastal California" into a climate zone, winter minimum, wind
 * exposure and soil — a form asking for those directly is the
 * onboarding nobody finishes, and a zone the user has to look up is one
 * they will guess wrong. The form still exists behind "Adjust details",
 * because an inferred zone drives hardiness advice and the user must be
 * able to correct it.
 */
export const ConditionsScreen: React.FC<Props> = ({ navigation, route }) => {
  const { colors, typography, spacing, radii } = useTheme();
  const kind = route.params?.kind ?? 'garden';
  const setting = LOCATION_SETTINGS[kind];
  const copy = COPY[kind];

  const { locationFor, setConditionsFor } = useConditions();
  const existing = locationFor(kind);
  const conditions = existing?.conditions ?? null;
  const interpreter = useLocationInterpreter('general');

  // Someone who already described this place is here to change it, so
  // start on the description field either way — seeded with what they
  // wrote last time, since re-editing means re-running the interpreter
  // on the original sentence rather than on a blank one.
  const [step, setStep] = useState<Step>('describe');
  const [description, setDescription] = useState(existing?.description ?? '');

  const [humidity, setHumidity] = useState<HumidityLevel>(
    conditions?.indoor?.humidity.level ?? 'average',
  );
  const [regime, setRegime] = useState<TemperatureRegime | null>(
    conditions?.indoor?.temperatureRegime ?? null,
  );
  const [zoneSystem, setZoneSystem] = useState<ClimateZone['system']>(
    conditions?.outdoor?.climateZone.system ?? 'USDA',
  );
  const [zone, setZone] = useState(conditions?.outdoor?.climateZone.zone ?? '');
  const [wind, setWind] = useState(conditions?.outdoor?.windExposure ?? 'normal');
  const [soil, setSoil] = useState<SoilTexture | null>(
    conditions?.outdoor?.soilTexture ?? null,
  );
  const [regionName, setRegionName] = useState(conditions?.regionName ?? '');
  const [soilPh, setSoilPh] = useState<SoilPhBand | 'unknown' | null>(
    conditions?.outdoor?.soilPh ?? null,
  );
  const [drainage, setDrainage] = useState<Drainage | null>(
    conditions?.outdoor?.drainage ?? null,
  );
  const [coastal, setCoastal] = useState(conditions?.outdoor?.coastal ?? false);
  const [zoneError, setZoneError] = useState('');
  const [saving, setSaving] = useState(false);

  const resolved = interpreter.result?.conditions ?? null;
  /**
   * The model read this as the other kind of place.
   *
   * `setting` is a hint, not an instruction, and the model is allowed to
   * override it — someone describing a windowsill while setting up their
   * garden gets indoor conditions back. Saving those under "garden"
   * would put indoor humidity where every outdoor answer looks for a
   * climate zone, so the mismatch is surfaced instead.
   */
  const mismatched = !!resolved && resolved.setting !== setting;
  const otherKind: LocationKind = kind === 'garden' ? 'home' : 'garden';

  // Move the screen along with the conversation, and mirror a resolved
  // answer into the form fields so "Adjust details" starts from what the
  // model worked out rather than from blanks.
  useEffect(() => {
    if (!interpreter.result) return;

    if (interpreter.result.outcome === 'needs_refinement') {
      setStep('questions');
      return;
    }
    if (!resolved) return;

    setRegionName(resolved.regionName ?? '');
    if (resolved.indoor) {
      setHumidity(resolved.indoor.humidity.level);
      setRegime(resolved.indoor.temperatureRegime ?? null);
    }
    if (resolved.outdoor) {
      setZoneSystem(resolved.outdoor.climateZone.system);
      setZone(resolved.outdoor.climateZone.zone);
      setWind(resolved.outdoor.windExposure);
      setSoil(resolved.outdoor.soilTexture ?? null);
      // The describe path fills these; the form must not drop them the
      // moment someone opens it to change the zone.
      setSoilPh(resolved.outdoor.soilPh ?? null);
      setDrainage(resolved.outdoor.drainage ?? null);
      setCoastal(resolved.outdoor.coastal ?? false);
    }
    setStep('confirm');
  }, [interpreter.result, resolved]);

  /** What the interpreter produced, kept for re-editing and display. */
  const notes = useCallback(
    () => ({
      description: description.trim() || existing?.description,
      interpretation: interpreter.result?.interpretation ?? existing?.interpretation,
      assumptions: interpreter.result?.assumptions ?? existing?.assumptions,
      confidence: interpreter.result?.confidence ?? existing?.confidence,
    }),
    [description, existing, interpreter.result],
  );

  /** Save what the interpreter resolved, untouched. */
  const handleAcceptResolved = useCallback(async () => {
    if (!resolved || mismatched) return;
    setSaving(true);
    try {
      // A resolved result has already been through the server's own
      // validator, so it needs no further checking here.
      await setConditionsFor(kind, resolved, notes());
      navigation.goBack();
    } finally {
      setSaving(false);
    }
  }, [resolved, mismatched, setConditionsFor, kind, notes, navigation]);

  /** Save the form — the corrected, or entirely manual, path. */
  const handleSaveForm = useCallback(async () => {
    // Exactly one branch, and which one is settled by the kind — the
    // API rejects a mismatch with a 400 rather than ignoring it.
    let next: LocalConditions;
    if (setting === 'indoor') {
      next = {
        setting: 'indoor',
        indoor: {
          humidity: { level: humidity },
          ...(regime ? { temperatureRegime: regime } : {}),
        },
      };
    } else {
      if (!zone.trim()) {
        setZoneError('Enter your climate zone, e.g. 7b.');
        return;
      }
      next = {
        setting: 'outdoor',
        outdoor: {
          climateZone: { system: zoneSystem, zone: zone.trim() },
          windExposure: wind,
          ...(soil ? { soilTexture: soil } : {}),
          ...(soilPh ? { soilPh } : {}),
          ...(drainage ? { drainage } : {}),
          ...(coastal ? { coastal: true } : {}),
          // Carried through from an interpretation: the user cannot
          // type these, and a guess is worse than the model's.
          ...(conditions?.outdoor?.winterMinC != null
            ? { winterMinC: conditions.outdoor.winterMinC }
            : {}),
          ...(conditions?.outdoor?.summerMaxC != null
            ? { summerMaxC: conditions.outdoor.summerMaxC }
            : {}),
        },
      };
    }
    // Worth more than the zone: a region carries rainfall, humidity and
    // season timing, and it is passed verbatim to every later call.
    if (regionName.trim()) next.regionName = regionName.trim();

    setSaving(true);
    try {
      await setConditionsFor(kind, next, notes());
      navigation.goBack();
    } finally {
      setSaving(false);
    }
  }, [
    setting,
    humidity,
    regime,
    zoneSystem,
    zone,
    wind,
    soil,
    soilPh,
    drainage,
    coastal,
    regionName,
    conditions,
    setConditionsFor,
    kind,
    notes,
    navigation,
  ]);

  const chipRow = <T extends string>(
    options: Array<{ value: T; label: string }>,
    selected: T | null,
    onSelect: (value: T) => void,
  ) => (
    <View style={[styles.chipRow, { gap: spacing.xs, marginTop: spacing.sm }]}>
      {options.map((option) => (
        <Chip
          key={option.value}
          label={option.label}
          variant={selected === option.value ? 'ok' : undefined}
          onPress={() => onSelect(option.value)}
        />
      ))}
    </View>
  );

  // ── Steps ──

  const renderDescribe = () => (
    <>
      <Card style={{ marginTop: spacing.lg }}>
        <Text style={[typography.h3, { color: colors.text }]}>{copy.prompt}</Text>
        <Text
          style={[
            typography.caption,
            { color: colors.textSecondary, marginTop: spacing.xs },
          ]}
        >
          {copy.hint}
        </Text>
        <View style={{ marginTop: spacing.md }}>
          <TextField
            placeholder={copy.placeholder}
            value={description}
            onChangeText={setDescription}
            multiline
            numberOfLines={3}
            editable={!interpreter.isWorking}
          />
        </View>
        <View style={{ marginTop: spacing.md }}>
          <Button
            variant="primary"
            label={interpreter.isWorking ? 'Working…' : 'Continue'}
            // The kind goes up as the setting hint, so "a sunny corner"
            // is read as a garden corner rather than a windowsill.
            onPress={() => interpreter.describe(description, setting)}
            disabled={!description.trim() || interpreter.isWorking}
          />
        </View>
      </Card>

      <View style={{ marginTop: spacing.md }}>
        <Button
          variant="text"
          label="Set it up myself"
          onPress={() => setStep('edit')}
        />
      </View>
    </>
  );

  const renderQuestions = () => (
    <Card style={{ marginTop: spacing.lg }}>
      <RefinementQuestions
        questions={interpreter.result?.questions ?? []}
        onSubmit={interpreter.answer}
        submitting={interpreter.isWorking}
      />
    </Card>
  );

  const renderMismatch = () => (
    <>
      <Card style={{ marginTop: spacing.lg }}>
        <Text style={[typography.h3, { color: colors.text }]}>
          That sounds like your {LOCATION_LABELS[otherKind].toLowerCase()}
        </Text>
        <Text
          style={[
            typography.body,
            { color: colors.text, marginTop: spacing.sm, lineHeight: 22 },
          ]}
        >
          {interpreter.result?.interpretation}
        </Text>
        <Text
          style={[
            typography.caption,
            { color: colors.textSecondary, marginTop: spacing.md },
          ]}
        >
          We read that as {resolved?.setting === 'indoor' ? 'indoors' : 'outdoors'},
          and this is your {copy.title.replace('Your ', '')}. Set up your{' '}
          {LOCATION_LABELS[otherKind].toLowerCase()} instead, or describe it again.
        </Text>
      </Card>

      <View style={{ marginTop: spacing.lg, gap: spacing.sm }}>
        <Button
          variant="primary"
          label={`Set up my ${LOCATION_LABELS[otherKind].toLowerCase()} instead`}
          onPress={() => navigation.replace('Conditions', { kind: otherKind })}
        />
        <Button
          variant="secondary"
          label="Describe it again"
          onPress={() => {
            interpreter.reset();
            setStep('describe');
          }}
        />
      </View>
    </>
  );

  const renderConfirm = () => {
    if (mismatched) return renderMismatch();

    // A low-confidence reading is a guess the user should look at
    // twice: an inferred zone drives hardiness advice, and a wrong one
    // kills plants.
    const unsure = interpreter.result?.confidence !== 'high';

    return (
      <>
        <Card style={{ marginTop: spacing.lg }}>
          <Text style={[typography.h3, { color: colors.text }]}>
            {unsure ? 'Have we got this right?' : 'Does this look right?'}
          </Text>
          <Text
            style={[
              typography.body,
              { color: colors.text, marginTop: spacing.sm, lineHeight: 22 },
            ]}
          >
            {interpreter.result?.interpretation}
          </Text>

          {/* What was guessed rather than said. An inferred climate zone
              drives hardiness advice, so a wrong guess is worth catching
              here rather than three screens later. */}
          {!!interpreter.result?.assumptions.length && (
            <View style={{ marginTop: spacing.md }}>
              <Text
                style={[
                  typography.caption,
                  { color: colors.textSecondary, fontWeight: '600' },
                ]}
              >
                We assumed
              </Text>
              {interpreter.result.assumptions.map((assumption) => (
                <Text
                  key={assumption}
                  style={[
                    typography.caption,
                    { color: colors.textSecondary, marginTop: spacing.xs },
                  ]}
                >
                  • {assumption}
                </Text>
              ))}
            </View>
          )}

          <View style={[styles.chipRow, { gap: spacing.xs, marginTop: spacing.md }]}>
            <Chip label={LOCATION_LABELS[kind]} variant="primary" />
            {!!resolved?.outdoor && (
              <Chip label={`Zone ${resolved.outdoor.climateZone.zone}`} variant="primary" />
            )}
            {!!resolved?.outdoor?.winterMinC && (
              <Chip label={`Winters to ${resolved.outdoor.winterMinC}°C`} variant="primary" />
            )}
            {!!resolved?.indoor && (
              <Chip label={`${resolved.indoor.humidity.level} air`} variant="primary" />
            )}
            {!!resolved?.indoor?.temperatureRegime && (
              <Chip label={resolved.indoor.temperatureRegime} variant="primary" />
            )}
          </View>

          {unsure && (
            <Text
              style={[
                typography.caption,
                { color: colors.textSecondary, marginTop: spacing.md },
              ]}
            >
              We weren't certain about this one — worth a look before you save it.
            </Text>
          )}
        </Card>

        <View style={{ marginTop: spacing.lg, gap: spacing.sm }}>
          <Button
            variant={unsure ? 'secondary' : 'primary'}
            label={saving ? 'Saving…' : 'Looks right'}
            icon="check"
            onPress={handleAcceptResolved}
            disabled={saving}
          />
          <Button
            variant={unsure ? 'primary' : 'secondary'}
            label="Adjust details"
            onPress={() => setStep('edit')}
          />
        </View>
      </>
    );
  };

  const renderForm = () => (
    <>
      {setting === 'indoor' ? (
        <>
          <Card style={{ marginTop: spacing.lg }}>
            <Text style={[typography.h3, { color: colors.text }]}>How humid is it?</Text>
            <Text
              style={[
                typography.caption,
                { color: colors.textSecondary, marginTop: spacing.xs },
              ]}
            >
              A rough guess is fine.
            </Text>
            {chipRow(HUMIDITY_OPTIONS, humidity, setHumidity)}
          </Card>

          <Card style={{ marginTop: spacing.md }}>
            <Text style={[typography.h3, { color: colors.text }]}>
              How warm is it kept? (optional)
            </Text>
            <Text
              style={[
                typography.caption,
                { color: colors.textSecondary, marginTop: spacing.xs },
              ]}
            >
              Pick "unheated" for a conservatory, porch or garage — indoors,
              but still cold in winter.
            </Text>
            {chipRow(REGIME_OPTIONS, regime, setRegime)}
          </Card>
        </>
      ) : (
        <>
          <Card style={{ marginTop: spacing.lg }}>
            <Text style={[typography.h3, { color: colors.text }]}>Climate zone</Text>
            <Text
              style={[
                typography.caption,
                { color: colors.textSecondary, marginTop: spacing.xs },
              ]}
            >
              This is what decides whether a plant survives your winter.
            </Text>
            {chipRow(ZONE_SYSTEMS, zoneSystem, setZoneSystem)}
            <View style={{ marginTop: spacing.md }}>
              <TextField
                label="Zone"
                placeholder={zoneSystem === 'RHS' ? 'e.g. H4' : 'e.g. 7b'}
                value={zone}
                onChangeText={(text) => {
                  setZone(text);
                  if (zoneError) setZoneError('');
                }}
                error={zoneError || undefined}
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={8}
                editable={!saving}
              />
            </View>
          </Card>

          <Card style={{ marginTop: spacing.md }}>
            <Text style={[typography.h3, { color: colors.text }]}>Wind exposure</Text>
            {chipRow(WIND_OPTIONS, wind, setWind)}
          </Card>

          <Card style={{ marginTop: spacing.md }}>
            <Text style={[typography.h3, { color: colors.text }]}>Soil (optional)</Text>
            <Text
              style={[
                typography.caption,
                { color: colors.textSecondary, marginTop: spacing.xs },
              ]}
            >
              Skip anything you're not sure about.
            </Text>
            {chipRow(SOIL_OPTIONS, soil, setSoil)}

            <Text
              style={[
                typography.bodySmall,
                { color: colors.text, marginTop: spacing.md, fontWeight: '500' },
              ]}
            >
              Acidity
            </Text>
            {chipRow(PH_OPTIONS, soilPh, setSoilPh)}

            <Text
              style={[
                typography.bodySmall,
                { color: colors.text, marginTop: spacing.md, fontWeight: '500' },
              ]}
            >
              Drainage
            </Text>
            {chipRow(DRAINAGE_OPTIONS, drainage, setDrainage)}

            <View style={{ marginTop: spacing.md }}>
              <Chip
                label="Near the coast"
                icon="water"
                variant={coastal ? 'ok' : undefined}
                onPress={() => setCoastal(!coastal)}
              />
            </View>
          </Card>
        </>
      )}

      <Card style={{ marginTop: spacing.md }}>
        <Text style={[typography.h3, { color: colors.text }]}>Region (optional)</Text>
        <Text
          style={[
            typography.caption,
            { color: colors.textSecondary, marginTop: spacing.xs },
          ]}
        >
          {setting === 'indoor'
            ? 'Kept indoors too — it sets day length and when the seasons turn.'
            : 'Worth more than the zone on its own — it carries rainfall and season timing.'}
        </Text>
        <View style={{ marginTop: spacing.sm }}>
          <TextField
            placeholder="e.g. coastal California"
            value={regionName}
            onChangeText={setRegionName}
            editable={!saving}
          />
        </View>
      </Card>

      <View style={{ marginTop: spacing.xl }}>
        <Button
          variant="primary"
          label={saving ? 'Saving…' : 'Save'}
          onPress={handleSaveForm}
          disabled={saving}
        />
      </View>
    </>
  );

  return (
    <Screen padding={0}>
      <AppBar title={copy.title} onBack={() => navigation.goBack()} />

      <ScrollView
        contentContainerStyle={{
          padding: spacing.screenPadding,
          paddingBottom: spacing.xxl,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <View
          style={[
            styles.banner,
            {
              backgroundColor: colors.primarySoft,
              borderRadius: radii.lg,
              padding: spacing.md,
              gap: spacing.sm,
            },
          ]}
        >
          <Icon name="info" size={20} color={colors.primary} />
          <Text style={[typography.bodySmall, { color: colors.text, flex: 1 }]}>
            {copy.banner}
          </Text>
        </View>

        {interpreter.error && (
          <View
            style={[
              styles.banner,
              {
                backgroundColor: colors.statusErrorSoft,
                borderRadius: radii.lg,
                padding: spacing.md,
                marginTop: spacing.md,
                gap: spacing.sm,
              },
            ]}
          >
            <Icon name="alert" size={20} color={colors.statusError} />
            <Text style={[typography.bodySmall, { color: colors.statusError, flex: 1 }]}>
              {interpreter.error} You can still set it up yourself.
            </Text>
          </View>
        )}

        {interpreter.isWorking && step === 'describe' && (
          <View style={[styles.banner, { marginTop: spacing.md, gap: spacing.sm }]}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={[typography.bodySmall, { color: colors.primary }]}>
              Working out your climate…
            </Text>
          </View>
        )}

        {step === 'describe' && renderDescribe()}
        {step === 'questions' && renderQuestions()}
        {step === 'confirm' && renderConfirm()}
        {step === 'edit' && renderForm()}
      </ScrollView>
    </Screen>
  );
};

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
  },
});
