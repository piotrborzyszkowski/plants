import React, { useEffect, useRef } from 'react';
import { Animated, Dimensions, StyleSheet, Image, View } from 'react-native';
import { colors } from '../theme';

const FADE_DURATION = 350;
const DISPLAY_DURATION = 2000;

/** Plantera logo aspect ratio (1408 × 768) */
const LOGO_ASPECT = 1408 / 768;
const SCREEN_WIDTH = Dimensions.get('window').width;

/**
 * ~70 % of screen width keeps ≥ 15 % padding on each side,
 * matching the native splash "contain" presentation.
 */
const LOGO_WIDTH = SCREEN_WIDTH * 0.7;
const LOGO_HEIGHT = LOGO_WIDTH / LOGO_ASPECT;

interface SplashOverlayProps {
  onFinish: () => void;
}

export const SplashOverlay: React.FC<SplashOverlayProps> = ({ onFinish }) => {
  const opacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const timer = setTimeout(() => {
      Animated.timing(opacity, {
        toValue: 0,
        duration: FADE_DURATION,
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) onFinish();
      });
    }, DISPLAY_DURATION);

    return () => clearTimeout(timer);
  }, [opacity, onFinish]);

  return (
    <Animated.View style={[styles.container, { opacity }]} pointerEvents="none">
      <View style={styles.logoWrap}>
        <Image
          source={require('../../assets/splash.png')}
          style={styles.logo}
          resizeMode="contain"
        />
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
  },
  logoWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  logo: {
    width: LOGO_WIDTH,
    height: LOGO_HEIGHT,
  },
});
