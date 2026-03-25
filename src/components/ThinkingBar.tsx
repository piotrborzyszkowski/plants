/**
 * ThinkingBar
 *
 * A thin animated progress bar that appears at the top of the screen
 * while the global ThinkingIndicator is active (i.e. a backend/AI call
 * has been in flight for longer than the configured delay).
 *
 * Place this component inside <ThinkingIndicatorProvider> but outside
 * <NavigationContainer> so it overlays all screens.
 */

import React, { useEffect, useRef } from 'react';
import { Animated, Dimensions, StyleSheet } from 'react-native';
import { useThinkingIndicator } from '../data';
import { colors } from '../theme';

const SCREEN_WIDTH = Dimensions.get('window').width;
/** Width of the sliding segment — 45 % of screen gives a natural sweep feel. */
const SEGMENT_WIDTH = Math.round(SCREEN_WIDTH * 0.45);

const SWEEP_DURATION_MS = 1100;
const FADE_IN_MS = 180;
const FADE_OUT_MS = 300;

export const ThinkingBar: React.FC = () => {
  const { isThinking } = useThinkingIndicator();

  const opacity = useRef(new Animated.Value(0)).current;
  const translateX = useRef(new Animated.Value(-SEGMENT_WIDTH)).current;
  const sweepLoop = useRef<Animated.CompositeAnimation | null>(null);

  useEffect(() => {
    if (isThinking) {
      // Snap the segment to its start position, then fade in and begin loop.
      translateX.setValue(-SEGMENT_WIDTH);

      Animated.timing(opacity, {
        toValue: 1,
        duration: FADE_IN_MS,
        useNativeDriver: true,
      }).start(() => {
        sweepLoop.current = Animated.loop(
          Animated.sequence([
            Animated.timing(translateX, {
              toValue: SCREEN_WIDTH,
              duration: SWEEP_DURATION_MS,
              useNativeDriver: true,
            }),
            // Reset instantaneously so the loop is seamless.
            Animated.timing(translateX, {
              toValue: -SEGMENT_WIDTH,
              duration: 0,
              useNativeDriver: true,
            }),
          ]),
        );
        sweepLoop.current.start();
      });
    } else {
      sweepLoop.current?.stop();
      sweepLoop.current = null;

      Animated.timing(opacity, {
        toValue: 0,
        duration: FADE_OUT_MS,
        useNativeDriver: true,
      }).start(() => {
        translateX.setValue(-SEGMENT_WIDTH);
      });
    }

    return () => {
      sweepLoop.current?.stop();
      sweepLoop.current = null;
    };
  }, [isThinking, opacity, translateX]);

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.track, { opacity }]}
    >
      <Animated.View
        style={[styles.segment, { transform: [{ translateX }] }]}
      />
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  /** Full-width clip container sitting at the top of the screen. */
  track: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 3,
    overflow: 'hidden',
    zIndex: 9998,
  },
  /** Sliding segment — slightly lighter at the edges for a soft glow. */
  segment: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: SEGMENT_WIDTH,
    height: 3,
    backgroundColor: colors.primary,
    borderRadius: 1.5,
  },
});
