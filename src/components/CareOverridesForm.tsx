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
}

/** Intervals people actually water on, rather than a free number field. */
const EVERY_N_DAYS = [1, 2, 3, 4, 5, 7, 10, 14, 21, 30];
const TIMES_PER_WEEK = [1, 2, 3, 4, 5, 6, 7];

export const CareOverridesForm: React.FC<Props> = ({
  value,
  onChange,
  setting = 'indoor',
}) => {
  const { colors, typography, spacing } = useTheme();

  const cadence = value.watering;
  const bands = setting === 'outdoor' ? OUTDOOR_LIGHT_BANDS : INDOOR_LIGHT_BANDS;

  const setCadence = (next: CareCadence | undefined) =>
    onChange({ ...value, watering: next });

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
      {label('Watering', 'Leave it blank if you are not sure yet.')}

      <View style={[styles.chipRow, { gap: spacing.sm, marginBottom: spacing.sm }]}>
        <Chip
          label="Every few days"
          selected={cadence?.patternType === 'EVERY_N_DAYS'}
          onPress={() =>
            setCadence(
              cadence?.patternType === 'EVERY_N_DAYS'
                ? undefined
                : { patternType: 'EVERY_N_DAYS', everyNDays: 7 },
            )
          }
        />
        <Chip
          label="Times a week"
          selected={cadence?.patternType === 'TIMES_PER_WEEK'}
          onPress={() =>
            setCadence(
              cadence?.patternType === 'TIMES_PER_WEEK'
                ? undefined
                : { patternType: 'TIMES_PER_WEEK', timesPerWeek: 2 },
            )
          }
        />
      </View>

      {cadence?.patternType === 'EVERY_N_DAYS' && (
        <View style={[styles.chipRow, { gap: spacing.xs, marginBottom: spacing.md }]}>
          {EVERY_N_DAYS.map((days) => (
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

      {label('Light')}
      <View style={[styles.chipRow, { gap: spacing.xs, marginBottom: spacing.md }]}>
        {bands.map((band: LightBand) => (
          <Chip
            key={band}
            label={LIGHT_SHORT_LABEL[band]}
            selected={value.light === band}
            onPress={() =>
              onChange({ ...value, light: value.light === band ? undefined : band })
            }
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
