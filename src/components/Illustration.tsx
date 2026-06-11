import React from 'react';
import { Image, ImageStyle, StyleProp } from 'react-native';

/**
 * Central registry of illustration assets used across the app.
 *
 * All illustrations are transparent-background PNGs living in
 * assets/illustrations/. The files currently checked in are 1x1
 * placeholders so the bundle builds; see assets/illustrations/README.md
 * for the generation prompt of each asset.
 */

const ILLUSTRATION_MAP = {
  heroHome:         require('../../assets/illustrations/hero-home.png'),
  emptyPlants:      require('../../assets/illustrations/empty-plants.png'),
  emptyAreas:       require('../../assets/illustrations/empty-areas.png'),
  emptyAreaPlants:  require('../../assets/illustrations/empty-area-plants.png'),
  emptyReminders:   require('../../assets/illustrations/empty-reminders.png'),
  placeholderPlant: require('../../assets/illustrations/placeholder-plant.png'),
  placeholderArea:  require('../../assets/illustrations/placeholder-area.png'),
  cameraPermission: require('../../assets/illustrations/camera-permission.png'),
  voiceCapture:     require('../../assets/illustrations/voice-capture.png'),
  aiThinking:       require('../../assets/illustrations/ai-thinking.png'),
  noSuggestions:    require('../../assets/illustrations/no-suggestions.png'),
  notFound:         require('../../assets/illustrations/not-found.png'),
} as const;

export type IllustrationName = keyof typeof ILLUSTRATION_MAP;

interface IllustrationProps {
  name: IllustrationName;
  /** Rendered width and height in dp. Defaults to 160. */
  size?: number;
  style?: StyleProp<ImageStyle>;
}

export const Illustration: React.FC<IllustrationProps> = ({
  name,
  size = 160,
  style,
}) => (
  <Image
    source={ILLUSTRATION_MAP[name]}
    style={[{ width: size, height: size }, style]}
    resizeMode="contain"
  />
);
