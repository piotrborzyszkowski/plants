import React, { useState, useCallback, useRef, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Animated,
  StyleSheet,
  AccessibilityInfo,
  Platform,
} from 'react-native';
import { useTheme } from '../theme';
import { Icon } from './Icon';
import { useAudioRecording } from '../hooks/useAudioRecording';

interface PlantDescriptionInputProps {
  value: string;
  onChangeText: (text: string) => void;
  /** Inline error shown below the field (replaces helper text) */
  error?: string;
}

const SIMULATED_TRANSCRIPTIONS = [
  'tall evergreen hedge for privacy',
  'colorful flowers for a sunny balcony',
  'low maintenance indoor plant for low light',
  'small herb garden for the kitchen window',
  'climbing plant for a north-facing wall',
];

export const PlantDescriptionInput: React.FC<PlantDescriptionInputProps> = ({
  value,
  onChangeText,
  error,
}) => {
  const { colors, typography, spacing, radii } = useTheme();
  const [focused, setFocused] = useState(false);
  const audio = useAudioRecording();
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const inputRef = useRef<TextInput>(null);

  const isListening = audio.state === 'recording';

  useEffect(() => {
    if (isListening) {
      const loop = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 1.35,
            duration: 600,
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnim, {
            toValue: 1,
            duration: 600,
            useNativeDriver: true,
          }),
        ]),
      );
      loop.start();
      return () => loop.stop();
    }
    pulseAnim.setValue(1);
  }, [isListening, pulseAnim]);

  const handleMicPress = useCallback(async () => {
    if (isListening) {
      await audio.stopRecording();

      const transcript =
        SIMULATED_TRANSCRIPTIONS[
          Math.floor(Math.random() * SIMULATED_TRANSCRIPTIONS.length)
        ];
      const separator = value.length > 0 && !value.endsWith(' ') ? ' ' : '';
      onChangeText(value + separator + transcript);

      AccessibilityInfo.announceForAccessibility('Voice input transcribed');
    } else {
      AccessibilityInfo.announceForAccessibility('Listening…');
      await audio.startRecording();
    }
  }, [isListening, audio, value, onChangeText]);

  const borderColor = error
    ? colors.statusError
    : focused
      ? colors.borderFocused
      : colors.border;

  return (
    <View style={styles.wrapper}>
      <Text
        style={[
          typography.bodySmall,
          {
            color: error ? colors.statusError : colors.text,
            marginBottom: spacing.xs,
            fontWeight: '500',
          },
        ]}
      >
        Describe what you want
      </Text>

      <View
        style={[
          styles.inputContainer,
          {
            borderWidth: 1,
            borderColor,
            borderRadius: radii.lg,
            backgroundColor: colors.surface,
          },
        ]}
      >
        <TextInput
          ref={inputRef}
          style={[
            typography.body,
            {
              color: colors.text,
              flex: 1,
              paddingHorizontal: spacing.md,
              paddingVertical: spacing.ms,
              minHeight: 44,
              maxHeight: 120,
              textAlignVertical: 'top',
            },
          ]}
          placeholder="2m high, evergreen, easy to maintain"
          placeholderTextColor={colors.textMuted}
          value={value}
          onChangeText={onChangeText}
          multiline
          blurOnSubmit
          returnKeyType="done"
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
        />

        <TouchableOpacity
          style={[
            styles.micButton,
            {
              marginRight: spacing.sm,
              backgroundColor: isListening
                ? colors.statusErrorSoft
                : colors.primarySoft,
              borderRadius: radii.full,
            },
          ]}
          onPress={handleMicPress}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={
            isListening ? 'Stop voice input' : 'Start voice input'
          }
          accessibilityState={{ busy: isListening }}
        >
          {isListening && (
            <Animated.View
              style={[
                styles.pulseRing,
                {
                  borderColor: colors.statusError,
                  borderRadius: radii.full,
                  transform: [{ scale: pulseAnim }],
                },
              ]}
              pointerEvents="none"
            />
          )}
          <Icon
            name={isListening ? 'mic' : 'micOutline'}
            size={20}
            color={isListening ? colors.statusError : colors.primary}
          />
        </TouchableOpacity>
      </View>

      {error ? (
        <Text
          style={[
            typography.caption,
            {
              color: colors.statusError,
              marginTop: spacing.xs,
            },
          ]}
          accessibilityRole="alert"
        >
          {error}
        </Text>
      ) : (
        <Text
          style={[
            typography.caption,
            {
              color: colors.textMuted,
              marginTop: spacing.xs,
            },
          ]}
        >
          Use your own words. You can include details like height, type, light,
          difficulty and where it will grow.
        </Text>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  micButton: {
    width: 36,
    height: 36,
    justifyContent: 'center',
    alignItems: 'center',
    alignSelf: 'center',
  },
  pulseRing: {
    ...StyleSheet.absoluteFillObject,
    borderWidth: 2,
    opacity: 0.4,
  },
});
