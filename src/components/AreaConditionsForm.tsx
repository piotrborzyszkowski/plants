import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useTheme } from '../theme';
import { Chip } from './Chip';
import { CompassRose } from './CompassRose';
import { Icon } from './Icon';
import type { AreaConditions } from '../models';
import { missingPlacementFields } from '../services/areaPlacement';

/**
 * The facts about a spot that shape which plants suit it.
 *
 * Asked on the area rather than per search, because they describe the
 * place: a balcony that takes its sun from the south does so every
 * visit. Only the setting is compulsory — the rest can be filled in
 * later, and a half-filled area simply sends no placement.
 *
 * `fields="required"` trims the form to the answers the API needs and
 * this area is still missing, for the just-in-time prompt on the
 * suggest screen.
 */
interface Props {
  value: AreaConditions;
  onChange: (next: AreaConditions) => void;
  /** 'all' shows every field; 'required' shows only what is missing. */
  fields?: 'all' | 'required';
  /** Hide the indoor/outdoor toggle when it has already been settled. */
  hideSetting?: boolean;
  /** Rendered above the fields — the describe-it-instead path. */
  header?: React.ReactNode;
  /** Slightly smaller controls, for the in-line prompt on a busy screen. */
  compact?: boolean;
}

const SUN_HOURS = [0, 1, 2, 3, 4, 5, 6, 8, 10, 12];

const WINDOW_DISTANCE: Array<{
  value: NonNullable<AreaConditions['windowDistance']>;
  label: string;
}> = [
  { value: 'windowsill', label: 'On the sill' },
  { value: 'within_1m', label: 'Within 1 m' },
  { value: '1_to_3m', label: '1–3 m' },
  { value: 'over_3m', label: 'Over 3 m' },
];

const WIND: Array<{ value: NonNullable<AreaConditions['wind']>; label: string }> = [
  { value: 'sheltered', label: 'Sheltered' },
  { value: 'normal', label: 'Normal' },
  { value: 'windy', label: 'Windy' },
];

export const AreaConditionsForm: React.FC<Props> = ({
  value,
  onChange,
  fields = 'all',
  hideSetting = false,
  header,
  compact = false,
}) => {
  const { colors, typography, spacing, radii } = useTheme();

  const missing = missingPlacementFields(value);
  const shows = (field: keyof AreaConditions) =>
    fields === 'all' || missing.includes(field);

  const set = (changes: Partial<AreaConditions>) => onChange({ ...value, ...changes });

  const label = (text: string, hint?: string) => (
    <View style={{ marginBottom: spacing.sm }}>
      <Text style={[typography.bodySmall, { color: colors.text, fontWeight: '500' }]}>
        {text}
      </Text>
      {!!hint && (
        <Text style={[typography.caption, { color: colors.textMuted, marginTop: 2 }]}>
          {hint}
        </Text>
      )}
    </View>
  );

  const chipRow = (children: React.ReactNode) => (
    <View style={[styles.chipRow, { gap: spacing.sm, marginBottom: spacing.md }]}>
      {children}
    </View>
  );

  return (
    <View>
      {header}

      {!hideSetting && (
        <View style={{ marginBottom: spacing.md }}>
          {label('Where is it?')}
          <View style={[styles.chipRow, { gap: spacing.sm }]}>
            <Chip
              label="Outdoors"
              icon="sun"
              selected={value.setting === 'outdoor'}
              // Switching setting invalidates the other branch's answers,
              // and keeping them would let an invalid pair be sent.
              onPress={() => onChange({ setting: 'outdoor' })}
            />
            <Chip
              label="Indoors"
              icon="area"
              selected={value.setting === 'indoor'}
              onPress={() => onChange({ setting: 'indoor' })}
            />
          </View>
        </View>
      )}

      {shows('directSunHours') && (
        <View>
          {label(
            'Hours of direct sun',
            'On a clear summer day. Zero is a real answer — a shaded corner.',
          )}
          {chipRow(
            SUN_HOURS.map((hours) => (
              <Chip
                key={hours}
                label={hours === 12 ? '12+' : `${hours}`}
                selected={value.directSunHours === hours}
                onPress={() => set({ directSunHours: hours })}
              />
            )),
          )}
        </View>
      )}

      {value.setting === 'outdoor' && shows('sunDirection') && (
        <View style={{ marginBottom: spacing.md }}>
          {/* Not "which way does it face": aspect and the direction the
              light arrives from part company wherever something tall
              stands in the way, and the light is what the model needs.
              The hint gives the test rather than a rule about trees —
              how much a tree matters depends on where it stands and how
              far off it is, which only the person standing there can
              see. */}
          {label(
            'Where does its sun come from?',
            'Look up from the spot: which way is the sky most open? That is where its light comes from.',
          )}
          <CompassRose
            value={value.sunDirection}
            onChange={(next) => set({ sunDirection: next })}
            size={compact ? 170 : 200}
            showSun
          />
        </View>
      )}

      {value.setting === 'indoor' && shows('windowDistance') && (
        <View>
          {label('How far from a window?')}
          {chipRow(
            WINDOW_DISTANCE.map((option) => (
              <Chip
                key={option.value}
                label={option.label}
                selected={value.windowDistance === option.value}
                onPress={() => set({ windowDistance: option.value })}
              />
            )),
          )}
        </View>
      )}

      {/* Optional detail — never asked in the just-in-time prompt. */}
      {fields === 'all' && value.setting === 'outdoor' && (
        <View>
          {label('How exposed is it?')}
          {chipRow(
            WIND.map((option) => (
              <Chip
                key={option.value}
                label={option.label}
                selected={value.wind === option.value}
                onPress={() =>
                  set({ wind: value.wind === option.value ? undefined : option.value })
                }
              />
            )),
          )}
        </View>
      )}

      {fields === 'all' && value.setting === 'indoor' && (
        <View style={{ marginBottom: spacing.md }}>
          {label(
            'Which way does the nearest window face?',
            'The window this spot gets its light from. Optional.',
          )}
          <CompassRose
            value={value.windowDirection}
            onChange={(next) => set({ windowDirection: next })}
            size={compact ? 170 : 200}
          />
        </View>
      )}
    </View>
  );
};

/**
 * The area's conditions as a row of chips — what the app knows about
 * this spot, at a glance.
 */
export const AreaConditionsSummary: React.FC<{
  conditions?: AreaConditions | null;
  onPress?: () => void;
}> = ({ conditions, onPress }) => {
  const { colors, typography, spacing, radii } = useTheme();

  const parts: string[] = [];
  if (conditions) {
    parts.push(conditions.setting === 'outdoor' ? 'Outdoors' : 'Indoors');
    if (conditions.directSunHours != null) {
      parts.push(`${conditions.directSunHours} h sun`);
    }
    // "Sun from SW", not "SW-facing" — the stored point is where the
    // light comes from, which is not always the wall's aspect.
    if (conditions.sunDirection) parts.push(`Sun from ${conditions.sunDirection}`);
    if (conditions.windowDistance) {
      parts.push(
        WINDOW_DISTANCE.find((o) => o.value === conditions.windowDistance)?.label ?? '',
      );
    }
    if (conditions.windowDirection) {
      parts.push(`Window faces ${conditions.windowDirection}`);
    }
    if (conditions.wind) {
      parts.push(conditions.wind.charAt(0).toUpperCase() + conditions.wind.slice(1));
    }
  }

  const body = conditions ? (
    <View style={[styles.chipRow, { gap: spacing.xs }]}>
      {parts.filter(Boolean).map((part) => (
        <Chip key={part} label={part} variant="primary" />
      ))}
    </View>
  ) : (
    <Text style={[typography.bodySmall, { color: colors.textMuted }]}>
      Not set — adding sun hours and direction makes suggestions much better.
    </Text>
  );

  if (!onPress) return body;

  return (
    <TouchableOpacity
      style={[styles.summaryRow, { gap: spacing.sm }]}
      onPress={onPress}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel="Edit area conditions"
    >
      <View style={{ flex: 1 }}>{body}</View>
      <Icon name="chevronRight" size={18} color={colors.textMuted} />
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
});
