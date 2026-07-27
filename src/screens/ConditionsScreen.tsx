import React, { useCallback, useState } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { useTheme } from '../theme';
import { Screen, AppBar, Card, Button, Chip, TextField, Icon } from '../components';
import { useConditions } from '../data';
import type {
  ClimateZone,
  HumidityLevel,
  LocalConditions,
  SoilTexture,
} from '../api';
import type { RootStackScreenProps } from '../navigation/types';

type Props = RootStackScreenProps<'Conditions'>;

const HUMIDITY_OPTIONS: Array<{ value: HumidityLevel; label: string }> = [
  { value: 'dry', label: 'Dry (under 40%)' },
  { value: 'average', label: 'Average (40–60%)' },
  { value: 'humid', label: 'Humid (over 60%)' },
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

const ZONE_SYSTEMS: Array<{ value: ClimateZone['system']; label: string }> = [
  { value: 'USDA', label: 'USDA' },
  { value: 'RHS', label: 'RHS' },
  { value: 'other', label: 'Other' },
];

/**
 * Where the user's plants live.
 *
 * Asked once, then attached to every AI call. It is the difference
 * between the model guessing and the model knowing: without it the
 * hardiness verdict is withheld entirely, because a wrong one kills a
 * plant (AI contract §5.1).
 *
 * The zone is typed rather than derived from location — deriving it
 * needs a zone dataset the app doesn't ship, and a wrong zone is worse
 * than an absent one.
 */
export const ConditionsScreen: React.FC<Props> = ({ navigation }) => {
  const { colors, typography, spacing, radii } = useTheme();
  const { conditions, setConditions } = useConditions();

  const [setting, setSetting] = useState<'indoor' | 'outdoor'>(
    conditions?.setting ?? 'indoor',
  );
  const [humidity, setHumidity] = useState<HumidityLevel>(
    conditions?.indoor?.humidity.level ?? 'average',
  );
  const [zoneSystem, setZoneSystem] = useState<ClimateZone['system']>(
    conditions?.outdoor?.climateZone.system ?? 'USDA',
  );
  const [zone, setZone] = useState(conditions?.outdoor?.climateZone.zone ?? '');
  const [wind, setWind] = useState(conditions?.outdoor?.windExposure ?? 'normal');
  const [soil, setSoil] = useState<SoilTexture | null>(
    conditions?.outdoor?.soilTexture ?? null,
  );
  const [zoneError, setZoneError] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSave = useCallback(async () => {
    // Exactly one branch, matching the setting — the API rejects a
    // mismatch with a 400 rather than ignoring it.
    let next: LocalConditions;
    if (setting === 'indoor') {
      next = { setting: 'indoor', indoor: { humidity: { level: humidity } } };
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
        },
      };
    }

    setSaving(true);
    try {
      await setConditions(next);
      navigation.goBack();
    } finally {
      setSaving(false);
    }
  }, [setting, humidity, zoneSystem, zone, wind, soil, setConditions, navigation]);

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

  return (
    <Screen padding={0}>
      <AppBar title="Your conditions" onBack={() => navigation.goBack()} />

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
            Telling us where your plants live makes every suggestion better —
            especially whether something will survive your winter.
          </Text>
        </View>

        <Card style={{ marginTop: spacing.lg }}>
          <Text style={[typography.h3, { color: colors.text }]}>
            Where do your plants live?
          </Text>
          {chipRow(
            [
              { value: 'indoor' as const, label: 'Indoors' },
              { value: 'outdoor' as const, label: 'Outdoors' },
            ],
            setting,
            setSetting,
          )}
        </Card>

        {setting === 'indoor' ? (
          <Card style={{ marginTop: spacing.md }}>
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
        ) : (
          <>
            <Card style={{ marginTop: spacing.md }}>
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
              <Text style={[typography.h3, { color: colors.text }]}>
                Soil type (optional)
              </Text>
              <Text
                style={[
                  typography.caption,
                  { color: colors.textSecondary, marginTop: spacing.xs },
                ]}
              >
                Skip it if you're not sure.
              </Text>
              {chipRow(SOIL_OPTIONS, soil, setSoil)}
            </Card>
          </>
        )}

        <View style={{ marginTop: spacing.xl }}>
          <Button
            variant="primary"
            label={saving ? 'Saving…' : 'Save'}
            onPress={handleSave}
            disabled={saving}
          />
        </View>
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
