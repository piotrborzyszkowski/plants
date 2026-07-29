import React, { useMemo } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import Svg, { Circle, G, Path } from 'react-native-svg';
import { useTheme } from '../theme';
import { Icon } from './Icon';
import type { CompassPoint } from '../api';

/**
 * Which direction a spot's sunlight comes from.
 *
 * Not the same as which way it faces, and the callers ask for the light:
 * a bed with tall trees across its south side takes its sun from
 * whichever way the sky is open, and indoors the answer is the nearest
 * window's aspect rather than the room's. The rose only records the
 * point — the copy around it says which point to pick.
 *
 * A row of eight chips answers that but reads like a settings form; a
 * rose reads like the question, and this is the field people are least
 * sure about, so the affordance matters more here than elsewhere.
 *
 * The direction is optional in the contract, so clearing has to stay
 * reachable: tapping the selected point deselects it, and a "Not sure"
 * button says so for anyone who would not think to try.
 */
interface Props {
  value?: CompassPoint;
  onChange: (next: CompassPoint | undefined) => void;
  /** Diameter in points. */
  size?: number;
  /** Shows the sun marker at the selection — outdoor sun direction only. */
  showSun?: boolean;
}

const POINTS: CompassPoint[] = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

const FULL_NAME: Record<CompassPoint, string> = {
  N: 'North',
  NE: 'North-east',
  E: 'East',
  SE: 'South-east',
  S: 'South',
  SW: 'South-west',
  W: 'West',
  NW: 'North-west',
};

/** Degrees clockwise from north, per point. */
function angleOf(point: CompassPoint): number {
  return POINTS.indexOf(point) * 45;
}

/** Cartesian offset from the centre, for an angle in degrees from north. */
function polar(angleDeg: number, radius: number): { x: number; y: number } {
  const radians = ((angleDeg - 90) * Math.PI) / 180;
  return { x: Math.cos(radians) * radius, y: Math.sin(radians) * radius };
}

/**
 * One petal of the star: a kite from the centre out to `tip`, with its
 * shoulders at half that radius, 45° either side.
 */
function petalPath(angleDeg: number, tip: number, shoulder: number, cx: number, cy: number) {
  const point = polar(angleDeg, tip);
  const left = polar(angleDeg - 45, shoulder);
  const right = polar(angleDeg + 45, shoulder);
  return [
    `M ${cx} ${cy}`,
    `L ${cx + left.x} ${cy + left.y}`,
    `L ${cx + point.x} ${cy + point.y}`,
    `L ${cx + right.x} ${cy + right.y}`,
    'Z',
  ].join(' ');
}

export const CompassRose: React.FC<Props> = ({
  value,
  onChange,
  size = 200,
  showSun = false,
}) => {
  const { colors, typography, spacing, radii } = useTheme();

  const centre = size / 2;
  const ringRadius = centre - 18;          // room for the letters outside
  const cardinalTip = ringRadius * 0.82;
  const ordinalTip = ringRadius * 0.58;
  const shoulder = ringRadius * 0.22;
  const labelRadius = ringRadius + 9;

  const petals = useMemo(
    () =>
      POINTS.map((point) => {
        const angle = angleOf(point);
        const cardinal = angle % 90 === 0;
        return {
          point,
          angle,
          cardinal,
          d: petalPath(
            angle,
            cardinal ? cardinalTip : ordinalTip,
            shoulder,
            centre,
            centre,
          ),
          label: polar(angle, labelRadius),
        };
      }),
    [centre, cardinalTip, ordinalTip, shoulder, labelRadius],
  );

  return (
    <View style={styles.wrapper}>
      <View style={{ width: size, height: size }}>
        <Svg width={size} height={size} pointerEvents="none">
          <Circle
            cx={centre}
            cy={centre}
            r={ringRadius}
            fill={colors.surfaceVariant}
            stroke={colors.border}
            strokeWidth={1}
          />
          {/* Cardinals first, then the short ordinal points over
              them: the star reads as light spokes laid on the long
              green arms, which is how a printed rose is drawn. Painting
              them in compass order let each arm cover its neighbour. */}
          <G>
            {[...petals]
              .sort((a, b) => Number(b.cardinal) - Number(a.cardinal))
              .map(({ point, d, cardinal }) => {
                const selected = value === point;
                return (
                  <Path
                    key={point}
                    d={d}
                    fill={
                      selected
                        ? colors.primary
                        : cardinal
                          ? colors.primarySoft
                          : colors.surface
                    }
                    stroke={selected ? colors.primary : colors.border}
                    strokeWidth={1}
                    strokeLinejoin="round"
                  />
                );
              })}
          </G>
          {/* Centre cap, over the petal points. */}
          <Circle
            cx={centre}
            cy={centre}
            r={ringRadius * 0.2}
            fill={colors.surface}
            stroke={colors.border}
            strokeWidth={1}
          />
        </Svg>

        {/* Touch targets and text sit above the drawing: the SVG is
            paint, these are the controls a screen reader finds. */}
        {petals.map(({ point, label, cardinal }) => {
          const selected = value === point;
          return (
            <TouchableOpacity
              key={point}
              style={[
                styles.hit,
                {
                  left: centre + label.x - 18,
                  top: centre + label.y - 14,
                },
              ]}
              // Tapping the selection clears it — the direction is
              // optional, and "I don't know" must stay reachable.
              onPress={() => onChange(selected ? undefined : point)}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={FULL_NAME[point]}
            >
              {selected && showSun ? (
                // At the chosen point the sun replaces the letter — the
                // centre cap already states the value, so nothing is
                // lost and the two never collide.
                <Icon name="sun" size={20} color={colors.statusWarn} />
              ) : (
                <Text
                  style={[
                    typography.caption,
                    {
                      color: selected ? colors.primary : colors.textSecondary,
                      fontWeight: selected || cardinal ? '700' : '500',
                    },
                  ]}
                >
                  {point}
                </Text>
              )}
            </TouchableOpacity>
          );
        })}

        {/* The centre reads back the answer, so the rose states its own
            value without the user decoding the fill. */}
        <View
          style={[
            styles.cap,
            { left: centre - 22, top: centre - 12 },
          ]}
          pointerEvents="none"
        >
          <Text
            style={[
              typography.bodySmall,
              { color: value ? colors.primary : colors.textMuted, fontWeight: '700' },
            ]}
          >
            {value ?? '?'}
          </Text>
        </View>

      </View>

      <TouchableOpacity
        onPress={() => onChange(undefined)}
        style={{ marginTop: spacing.xs, padding: spacing.xs, borderRadius: radii.md }}
        accessibilityRole="button"
        accessibilityLabel="Clear direction"
      >
        <Text style={[typography.caption, { color: colors.textSecondary }]}>
          {value ? `${FULL_NAME[value]} · tap to clear` : 'Not sure? Leave it unset.'}
        </Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
  },
  hit: {
    position: 'absolute',
    width: 36,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cap: {
    position: 'absolute',
    width: 44,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
