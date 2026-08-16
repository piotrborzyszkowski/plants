import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../theme';
import { Chip } from './Chip';
import { TextField } from './TextField';
import {
  INDOOR_LIGHT_BANDS,
  LIGHT_SHORT_LABEL,
  OUTDOOR_LIGHT_BANDS,
} from '../services/plantCare';
import type { CareCadence, CareOverrides, LightBand } from '../models';

/**
 * Setting care by hand — in the same vocabulary the API answers in.
 *
 * Free text used to live here, which meant a cadence the app could
 * read back only as a sentence: not schedulable, not comparable, and
 * lost the moment it needed to become a reminder. Everything here maps
 * onto a field the rest of the app already understands.
 *
 * All of it is optional. A plant with nothing set simply has nothing
 * known about it, which the detail screen says plainly.
 */
interface Props {
  value: CareOverrides;
  onChange: (next: CareOverrides) => void;
  /**
   * Which light scale to offer. "Bright indirect" is meaningless
   * outdoors and "full sun" behind glass isn't full sun, so the two
   * scales are never mixed.
   */
  setting?: 'indoor' | 'outdoor';
  /**
   * What the fetched profile already answers, shown as the selected
   * chips.
   *
   * Displayed, never copied into `value`: an empty override still means
   * "use the profile", so a plant does not end up carrying a frozen
   * duplicate of an answer that may be refetched later. The user sees
   * the plan they are about to save rather than an empty form sitting
   * on top of one.
   */
  suggested?: { watering?: CareCadence | null; light?: LightBand | null };
}

/** Intervals people actually water on, rather than a free number field. */
const EVERY_N_DAYS = [1, 2, 3, 4, 5, 7, 10, 14, 21, 30];
const TIMES_PER_WEEK = [1, 2, 3, 4, 5, 6, 7];

/** Where a pattern starts when picked with no suggestion to inherit. */
const DEFAULT_CADENCE: Record<CareCadence['patternType'], CareCadence> = {
  EVERY_N_DAYS: { patternType: 'EVERY_N_DAYS', everyNDays: 7 },
  TIMES_PER_WEEK: { patternType: 'TIMES_PER_WEEK', timesPerWeek: 2 },
};

const sameCadence = (a?: CareCadence, b?: CareCadence): boolean =>
  !!a
  && !!b
  && a.patternType === b.patternType
  && a.everyNDays === b.everyNDays
  && a.timesPerWeek === b.timesPerWeek;

export const CareOverridesForm: React.FC<Props> = ({
  value,
  onChange,
  setting = 'indoor',
  suggested,
}) => {
  const { colors, typography, spacing } = useTheme();

  const suggestedCadence = suggested?.watering ?? undefined;
  const suggestedLight = suggested?.light ?? undefined;

  // What the chips show: the user's own answer when they have given
  // one, the profile's otherwise.
  const cadence = value.watering ?? suggestedCadence;
  const light = value.light ?? suggestedLight;

  const bands = setting === 'outdoor' ? OUTDOOR_LIGHT_BANDS : INDOOR_LIGHT_BANDS;

  /**
   * Store an override only where it differs from the suggestion —
   * re-picking what the profile already said is agreement, not an
   * override, and should leave the plant deferring to the profile.
   */
  const setCadence = (next: CareCadence | undefined) =>
    onChange({
      ...value,
      watering: sameCadence(next, suggestedCadence) ? undefined : next,
    });

  const setLight = (next: LightBand | undefined) =>
    onChange({ ...value, light: next === suggestedLight ? undefined : next });

  const pickPattern = (patternType: CareCadence['patternType']) => {
    // Tapping your own choice again drops it: back to the profile's
    // answer, or to blank when nothing was fetched.
    if (value.watering?.patternType === patternType) return setCadence(undefined);
    // Already showing the profile's answer for this pattern — there is
    // nothing to select and nothing to clear.
    if (!value.watering && cadence?.patternType === patternType) return;
    // Inherit the suggestion's number when switching back to its
    // pattern, so a stray tap does not quietly reset the schedule.
    setCadence(
      suggestedCadence?.patternType === patternType
        ? suggestedCadence
        : DEFAULT_CADENCE[patternType],
    );
  };

  const pickLight = (band: LightBand) => {
    if (value.light === band) return setLight(undefined);
    if (!value.light && light === band) return;
    setLight(band);
  };

  /**
   * The intervals to offer, with whatever is currently selected folded
   * in. The contract allows any 1–60, so a profile answering "every 6
   * days" has no chip to land on in the shortlist — and a pattern
   * selected with no number under it is exactly the half-set state
   * these chips exist to avoid.
   */
  const dayOptions =
    cadence?.patternType === 'EVERY_N_DAYS'
      && cadence.everyNDays
      && !EVERY_N_DAYS.includes(cadence.everyNDays)
      ? [...EVERY_N_DAYS, cadence.everyNDays].sort((a, b) => a - b)
      : EVERY_N_DAYS;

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

  return (
    <View>
      {label(
        'Watering',
        suggestedCadence
          ? 'Suggested for this plant. Tap to change it.'
          : 'Leave it blank if you are not sure yet.',
      )}

      <View style={[styles.chipRow, { gap: spacing.sm, marginBottom: spacing.sm }]}>
        <Chip
          label="Every few days"
          selected={cadence?.patternType === 'EVERY_N_DAYS'}
          onPress={() => pickPattern('EVERY_N_DAYS')}
        />
        <Chip
          label="Times a week"
          selected={cadence?.patternType === 'TIMES_PER_WEEK'}
          onPress={() => pickPattern('TIMES_PER_WEEK')}
        />
      </View>

      {cadence?.patternType === 'EVERY_N_DAYS' && (
        <View style={[styles.chipRow, { gap: spacing.xs, marginBottom: spacing.md }]}>
          {dayOptions.map((days) => (
            <Chip
              key={days}
              label={days === 1 ? 'Daily' : `${days} days`}
              selected={cadence.everyNDays === days}
              onPress={() =>
                setCadence({ patternType: 'EVERY_N_DAYS', everyNDays: days })
              }
            />
          ))}
        </View>
      )}

      {cadence?.patternType === 'TIMES_PER_WEEK' && (
        <View style={[styles.chipRow, { gap: spacing.xs, marginBottom: spacing.md }]}>
          {TIMES_PER_WEEK.map((times) => (
            <Chip
              key={times}
              label={times === 1 ? 'Once' : `${times}×`}
              selected={cadence.timesPerWeek === times}
              onPress={() =>
                setCadence({ patternType: 'TIMES_PER_WEEK', timesPerWeek: times })
              }
            />
          ))}
        </View>
      )}

      {label(
        'Light',
        suggestedLight ? 'Suggested for this plant. Tap to change it.' : undefined,
      )}
      <View style={[styles.chipRow, { gap: spacing.xs, marginBottom: spacing.md }]}>
        {bands.map((band: LightBand) => (
          <Chip
            key={band}
            label={LIGHT_SHORT_LABEL[band]}
            selected={light === band}
            onPress={() => pickLight(band)}
          />
        ))}
      </View>

      <TextField
        label="Anything else"
        placeholder="e.g. the cat chews it — keep it high"
        value={value.note ?? ''}
        onChangeText={(text) => onChange({ ...value, note: text })}
        multiline
        numberOfLines={2}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
  },
});
