import React, { useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import { useTheme } from '../theme';
import { Screen, AppBar, Button, Icon } from '../components';
import { useAudioRecording } from '../hooks';
import type { RootStackScreenProps, CaptureData } from '../navigation/types';

type Props = RootStackScreenProps<'VoiceCapture'>;

/** Format seconds → "0:05", "1:23", etc. */
function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export const VoiceCaptureScreen: React.FC<Props> = ({ navigation, route }) => {
  const { colors, typography, spacing, radii, shadows } = useTheme();
  const audio = useAudioRecording();
  const areaIdParam = route.params?.areaId;

  // ── Handlers ──

  const handleBack = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handleMicPress = useCallback(() => {
    if (audio.state === 'idle') {
      audio.startRecording();
    } else if (audio.state === 'recording') {
      audio.stopRecording();
    }
  }, [audio]);

  const handleContinue = useCallback(() => {
    if (!audio.audioUri) return;

    const captureData: CaptureData = {
      mode: 'have',
      photo: null,
      audioNote: audio.audioUri,
      textNote: 'Voice note: [voice description attached]',
      targetAreaId: areaIdParam ?? null,
    };

    navigation.navigate('AddPlant', {
      captureData,
      areaId: areaIdParam,
    });
  }, [audio.audioUri, navigation, areaIdParam]);

  const handleReRecord = useCallback(() => {
    audio.deleteRecording();
  }, [audio]);

  // ── Render: Idle state (before recording) ──

  const renderIdleState = () => (
    <View style={styles.centeredContent}>
      <Icon name="mic" size={48} color={colors.textMuted} />
      <Text
        style={[
          typography.h2,
          { color: colors.text, marginTop: spacing.lg, textAlign: 'center' },
        ]}
      >
        Describe your plant
      </Text>
      <Text
        style={[
          typography.body,
          {
            color: colors.textSecondary,
            marginTop: spacing.sm,
            textAlign: 'center',
            paddingHorizontal: spacing.xl,
          },
        ]}
      >
        Tap the microphone to start recording a voice note about your plant.
      </Text>
    </View>
  );

  // ── Render: Recording state ──

  const renderRecordingState = () => (
    <View style={styles.centeredContent}>
      {/* Pulsing ring */}
      <View
        style={[
          styles.pulseRing,
          {
            borderColor: colors.statusError,
            borderWidth: 3,
          },
        ]}
      >
        <View
          style={[
            styles.recordDotLarge,
            { backgroundColor: colors.statusError },
          ]}
        />
      </View>

      <Text
        style={[
          typography.h1,
          { color: colors.statusError, marginTop: spacing.lg },
        ]}
      >
        {formatDuration(audio.duration)}
      </Text>
      <Text
        style={[
          typography.body,
          { color: colors.textSecondary, marginTop: spacing.sm },
        ]}
      >
        Listening… Tap to stop
      </Text>
    </View>
  );

  // ── Render: Recorded state (review) ──

  const renderRecordedState = () => (
    <View style={styles.centeredContent}>
      {/* Success indicator */}
      <View
        style={[
          styles.successIcon,
          {
            backgroundColor: colors.primarySoft,
            borderRadius: radii.full,
          },
        ]}
      >
        <Icon name="check" size={40} color={colors.primary} />
      </View>

      <Text
        style={[
          typography.h2,
          { color: colors.text, marginTop: spacing.lg, textAlign: 'center' },
        ]}
      >
        Voice note attached
      </Text>
      <Text
        style={[
          typography.body,
          {
            color: colors.textSecondary,
            marginTop: spacing.sm,
            textAlign: 'center',
          },
        ]}
      >
        {formatDuration(audio.duration)} recorded
      </Text>

      {/* Playback controls */}
      <View
        style={[
          styles.playbackRow,
          {
            backgroundColor: colors.primarySoft,
            borderRadius: radii.pill,
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.ms,
            marginTop: spacing.lg,
          },
        ]}
      >
        <TouchableOpacity
          onPress={audio.isPlaying ? audio.pauseAudio : audio.playAudio}
          style={[
            styles.playButton,
            {
              backgroundColor: colors.primary,
              borderRadius: radii.full,
            },
          ]}
          accessibilityRole="button"
          accessibilityLabel={audio.isPlaying ? 'Pause' : 'Play'}
        >
          <Icon
            name={audio.isPlaying ? 'pause' : 'play'}
            size={18}
            color={colors.textOnPrimary}
          />
        </TouchableOpacity>
        <Text
          style={[
            typography.bodySmall,
            { color: colors.primary, marginLeft: spacing.sm, flex: 1 },
          ]}
        >
          {audio.isPlaying ? 'Playing…' : 'Play voice note'}
        </Text>
        <TouchableOpacity
          onPress={handleReRecord}
          accessibilityRole="button"
          accessibilityLabel="Delete and re-record"
        >
          <Icon name="delete" size={20} color={colors.textSecondary} />
        </TouchableOpacity>
      </View>
    </View>
  );

  // ── Render: Main mic button ──

  const renderMicButton = () => {
    if (audio.state === 'recorded') return null;

    const isRecording = audio.state === 'recording';

    return (
      <TouchableOpacity
        style={[
          styles.micButtonLarge,
          {
            backgroundColor: isRecording ? colors.statusErrorSoft : colors.primarySoft,
            borderColor: isRecording ? colors.statusError : colors.primary,
            ...shadows.md,
          },
        ]}
        onPress={handleMicPress}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={isRecording ? 'Stop recording' : 'Start recording'}
      >
        <Icon
          name={isRecording ? 'stop' : 'mic'}
          size={36}
          color={isRecording ? colors.statusError : colors.primary}
        />
      </TouchableOpacity>
    );
  };

  // ── Main render ──

  return (
    <Screen>
      <AppBar title="Voice note" onBack={handleBack} />

      <View style={[styles.container, { padding: spacing.screenPadding }]}>
        {/* Content area */}
        <View style={styles.contentArea}>
          {audio.state === 'idle' && renderIdleState()}
          {audio.state === 'recording' && renderRecordingState()}
          {audio.state === 'recorded' && renderRecordedState()}
        </View>

        {/* Mic button */}
        <View style={styles.micArea}>
          {renderMicButton()}
        </View>

        {/* Bottom action */}
        <View
          style={[
            styles.bottomAction,
            {
              paddingVertical: spacing.ms,
              borderTopWidth: audio.state === 'recorded' ? 1 : 0,
              borderTopColor: colors.border,
            },
          ]}
        >
          {audio.state === 'recorded' && (
            <Button
              variant="primary"
              label="Continue"
              icon="arrowRight"
              onPress={handleContinue}
            />
          )}
        </View>
      </View>
    </Screen>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  contentArea: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  centeredContent: {
    alignItems: 'center',
    paddingHorizontal: 24,
  },

  // Recording visual
  pulseRing: {
    width: 80,
    height: 80,
    borderRadius: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  recordDotLarge: {
    width: 24,
    height: 24,
    borderRadius: 12,
  },

  // Success indicator
  successIcon: {
    width: 80,
    height: 80,
    justifyContent: 'center',
    alignItems: 'center',
  },

  // Playback
  playbackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'stretch',
  },
  playButton: {
    width: 32,
    height: 32,
    justifyContent: 'center',
    alignItems: 'center',
  },

  // Mic button
  micArea: {
    alignItems: 'center',
    paddingVertical: 16,
  },
  micButtonLarge: {
    width: 80,
    height: 80,
    borderRadius: 40,
    borderWidth: 3,
    justifyContent: 'center',
    alignItems: 'center',
  },

  // Bottom
  bottomAction: {
    alignItems: 'center',
    minHeight: 60,
    justifyContent: 'center',
  },
});

