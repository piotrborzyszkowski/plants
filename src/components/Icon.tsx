import React from 'react';
import { StyleSheet } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';

/**
 * Icon component backed by @expo/vector-icons (Ionicons + MaterialCommunityIcons).
 *
 * All icon names used across the app are mapped to real vector icons that render
 * correctly in both Expo Go and development builds.
 */

type IconLib = 'ion' | 'mci';

interface IconEntry {
  lib: IconLib;
  glyph: string;
}

const ICON_MAP: Record<string, IconEntry> = {
  camera:       { lib: 'ion', glyph: 'camera' },
  plant:        { lib: 'mci', glyph: 'sprout' },
  area:         { lib: 'ion', glyph: 'grid-outline' },
  voice:        { lib: 'ion', glyph: 'mic' },
  settings:     { lib: 'ion', glyph: 'settings-sharp' },
  back:         { lib: 'ion', glyph: 'chevron-back' },
  chevronRight: { lib: 'ion', glyph: 'chevron-forward' },
  plus:         { lib: 'ion', glyph: 'add' },
  search:       { lib: 'ion', glyph: 'search' },
  close:        { lib: 'ion', glyph: 'close' },
  check:        { lib: 'ion', glyph: 'checkmark' },
  leaf:         { lib: 'ion', glyph: 'leaf' },
  sun:          { lib: 'ion', glyph: 'sunny' },
  water:        { lib: 'ion', glyph: 'water' },
  alert:        { lib: 'ion', glyph: 'alert-circle' },
  info:         { lib: 'ion', glyph: 'information-circle' },
  help:         { lib: 'ion', glyph: 'help-circle' },
  mic:          { lib: 'ion', glyph: 'mic' },
  micOutline:   { lib: 'ion', glyph: 'mic-outline' },
  play:         { lib: 'ion', glyph: 'play' },
  pause:        { lib: 'ion', glyph: 'pause' },
  stop:         { lib: 'ion', glyph: 'stop' },
  delete:       { lib: 'ion', glyph: 'trash' },
  image:        { lib: 'ion', glyph: 'image' },
  record:       { lib: 'ion', glyph: 'radio-button-on' },
  arrowRight:   { lib: 'ion', glyph: 'arrow-forward' },
  edit:         { lib: 'ion', glyph: 'create-outline' },
  flash:        { lib: 'ion', glyph: 'flash' },
  flashOff:     { lib: 'ion', glyph: 'flash-off' },
  switchCamera: { lib: 'ion', glyph: 'camera-reverse' },
  flask:        { lib: 'mci', glyph: 'flask-outline' },
  account:      { lib: 'ion', glyph: 'person-circle-outline' },
  logout:       { lib: 'ion', glyph: 'log-out-outline' },
  premium:      { lib: 'ion', glyph: 'sparkles' },
  snow:         { lib: 'ion', glyph: 'snow' },
  temperature:  { lib: 'mci', glyph: 'thermometer' },
  bug:          { lib: 'mci', glyph: 'bug-outline' },
  refresh:      { lib: 'ion', glyph: 'refresh' },
  cloud:        { lib: 'ion', glyph: 'cloud-outline' },
  compass:      { lib: 'ion', glyph: 'compass-outline' },
  wind:         { lib: 'mci', glyph: 'weather-windy' },
};

export type IconName = keyof typeof ICON_MAP;

interface IconProps {
  name: IconName;
  size?: number;
  color?: string;
}

export const Icon: React.FC<IconProps> = ({ name, size = 24, color }) => {
  const entry = ICON_MAP[name];

  if (!entry) {
    // Fallback — should never happen if IconName is typed correctly
    return null;
  }

  if (entry.lib === 'mci') {
    return (
      <MaterialCommunityIcons
        name={entry.glyph as any}
        size={size}
        color={color}
        style={styles.icon}
      />
    );
  }

  return (
    <Ionicons
      name={entry.glyph as any}
      size={size}
      color={color}
      style={styles.icon}
    />
  );
};

const styles = StyleSheet.create({
  icon: {
    textAlign: 'center',
  },
});
