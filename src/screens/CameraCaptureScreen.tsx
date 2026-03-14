import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useTheme } from '../theme';
import { Screen, AppBar, Button, Tabs, TextField, Icon } from '../components';
import { usePhotoCapture, useAudioRecorder } from '../hooks';
import type { RootStackScreenProps, CaptureMode, CaptureData } from '../navigation/types';

type Props = RootStackScreenProps<'CameraCapture'>;

// ── Tab definitions ──

const MODE_TABS = [
  { key: 'have' as CaptureMode, label: 'Mam roślinę tutaj' },
  { key: 'want' as CaptureMode, label: 'Chcę roślinę tutaj' },
];

// ── Capture copy per mode ──

const CAPTURE_COPY: Record<CaptureMode, string> = {
  have: 'Zrób zdjęcie rośliny',
  want: 'Zrób zdjęcie miejsca na roślinę',
};

// ─────────────────────────────────────────────────────────────────

export const CameraCaptureScreen: React.FC<Props> = ({ navigation, route }) => {
  const { colors, typography, spacing, radii, shadows } = useTheme();

  // ── State: mode tab ──
  const initialMode: CaptureMode = route.params?.mode ?? 'have';
  const [mode, setMode] = useState<CaptureMode>(initialMode);

  // ── State: photo capture ──
  const { photoUri, hasPhoto, takePhoto } = usePhotoCapture();

  // ── State: audio recorder ──
  const audio = useAudioRecorder();

  // ── State: text note ──
  const [textNote, setTextNote] = useState('');

  // ── Derived: can proceed ──
  const canProceed = useMemo(
    () => hasPhoto || audio.hasRecording || textNote.trim().length > 0,
    [hasPhoto, audio.hasRecording, textNote],
  );

  // ── Handlers ──

  const handleNext = () => {
    const captureData: CaptureData = {
      mode,
      photoUri,
      audioUri: audio.audioUri,
      textNote: textNote.trim(),
    };
    navigation.navigate('Analysis', { captureData });
  };

  const handleSettings = () => {
    // Placeholder – settings not yet implemented
  };

  // ── Audio button handler ──
  const handleAudioPress = () => {
    switch (audio.status) {
      case 'idle':
        audio.startRecording();
        break;
      case 'recording':
        audio.stopRecording();
        break;
      case 'recorded':
        audio.playRecording();
        break;
      case 'playing':
        audio.stopPlayback();
        break;
    }
  };

  // ──────────────────────────── Render ──────────────────────────

  return (
    <Screen padding={0}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* ── App bar ── */}
        <View style={{ paddingHorizontal: spacing.screenPadding }}>
          <AppBar
            title="Roślina"
            onBack={() => navigation.goBack()}
            rightAction={
              <Button
                variant="icon"
                icon="settings"
                size="sm"
                onPress={handleSettings}
                accessibilityLabel="Ustawienia"
              />
            }
          />
        </View>

        {/* ── Mode tabs ── */}
        <View
          style={{
            paddingHorizontal: spacing.screenPadding,
            paddingTop: spacing.sm,
            paddingBottom: spacing.ms,
          }}
        >
          <Tabs
            tabs={MODE_TABS}
            activeKey={mode}
            onChange={(key) => setMode(key as CaptureMode)}
          />
        </View>

        {/* ── Scrollable content ── */}
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingBottom: spacing.xxl }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* ── Camera preview / photo ── */}
          <View
            style={{
              marginHorizontal: spacing.screenPadding,
              marginBottom: spacing.md,
            }}
          >
            <View
              style={[
                styles.cameraPreview,
                {
                  backgroundColor: colors.surfaceVariant,
                  borderRadius: radii.xl,
                  borderWidth: 1,
                  borderColor: colors.border,
                },
              ]}
            >
              {hasPhoto ? (
                // Photo captured – show mock preview
                <View style={styles.previewContent}>
                  <Icon name="image" size={64} color={colors.primary} />
                  <Text
                    style={[
                      typography.bodySmall,
                      { color: colors.textSecondary, marginTop: spacing.sm },
                    ]}
                  >
                    Zdjęcie zrobione ✓
                  </Text>
                  <Text
                    style={[
                      typography.caption,
                      { color: colors.textMuted, marginTop: spacing.xs },
                    ]}
                  >
                    {photoUri}
                  </Text>
                </View>
              ) : (
                // No photo yet – show camera placeholder
                <View style={styles.previewContent}>
                  <Icon name="camera" size={64} color={colors.textMuted} />
                  <Text
                    style={[
                      typography.bodySmall,
                      { color: colors.textMuted, marginTop: spacing.sm },
                    ]}
                  >
                    Podgląd kamery
                  </Text>
                </View>
              )}
            </View>
          </View>

          {/* ── Notes section ── */}
          <View
            style={{
              paddingHorizontal: spacing.screenPadding,
            }}
          >
            <Text
              style={[
                typography.bodySmall,
                {
                  color: colors.textSecondary,
                  marginBottom: spacing.ms,
                  fontWeight: '500',
                },
              ]}
            >
              Notatka (opcjonalnie)
            </Text>

            {/* ── Audio recorder ── */}
            <View
              style={[
                styles.audioSection,
                {
                  backgroundColor: colors.surface,
                  borderRadius: radii.lg,
                  borderWidth: 1,
                  borderColor: colors.border,
                  padding: spacing.md,
                  marginBottom: spacing.ms,
                },
              ]}
            >
              {audio.status === 'idle' && (
                <TouchableOpacity
                  style={styles.audioRow}
                  onPress={handleAudioPress}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel="Nagraj notatkę audio"
                >
                  <View
                    style={[
                      styles.micCircle,
                      {
                        backgroundColor: colors.primarySoft,
                        width: 44,
                        height: 44,
                        borderRadius: 22,
                      },
                    ]}
                  >
                    <Icon name="mic" size={24} color={colors.primary} />
                  </View>
                  <Text
                    style={[
                      typography.body,
                      { color: colors.text, marginLeft: spacing.ms },
                    ]}
                  >
                    Nagraj notatkę
                  </Text>
                </TouchableOpacity>
              )}

              {audio.status === 'recording' && (
                <TouchableOpacity
                  style={styles.audioRow}
                  onPress={handleAudioPress}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel="Zatrzymaj nagrywanie"
                >
                  <View
                    style={[
                      styles.micCircle,
                      {
                        backgroundColor: colors.statusErrorSoft,
                        width: 44,
                        height: 44,
                        borderRadius: 22,
                      },
                    ]}
                  >
                    <Icon name="record" size={20} color={colors.statusError} />
                  </View>
                  <View style={{ marginLeft: spacing.ms, flex: 1 }}>
                    <Text style={[typography.body, { color: colors.statusError }]}>
                      Nagrywanie… {audio.durationFormatted}
                    </Text>
                    <Text style={[typography.caption, { color: colors.textMuted }]}>
                      Kliknij, by zatrzymać
                    </Text>
                  </View>
                </TouchableOpacity>
              )}

              {(audio.status === 'recorded' || audio.status === 'playing') && (
                <View>
                  <View style={styles.audioRow}>
                    {/* Waveform placeholder */}
                    <View
                      style={[
                        styles.waveformBar,
                        {
                          backgroundColor: colors.primarySoft,
                          borderRadius: radii.sm,
                          flex: 1,
                          height: 36,
                          justifyContent: 'center',
                          paddingHorizontal: spacing.ms,
                        },
                      ]}
                    >
                      <Text style={[typography.caption, { color: colors.primary }]}>
                        {audio.status === 'playing'
                          ? `▶ ${audio.playbackFormatted} / ${audio.durationFormatted}`
                          : `🎵 ${audio.durationFormatted}`}
                      </Text>
                    </View>
                  </View>

                  <View
                    style={[
                      styles.audioActions,
                      { marginTop: spacing.sm, gap: spacing.sm },
                    ]}
                  >
                    <TouchableOpacity
                      style={[
                        styles.audioActionButton,
                        {
                          backgroundColor: colors.primarySoft,
                          borderRadius: radii.pill,
                          paddingVertical: spacing.xs,
                          paddingHorizontal: spacing.ms,
                        },
                      ]}
                      onPress={handleAudioPress}
                      activeOpacity={0.7}
                    >
                      <Icon
                        name={audio.status === 'playing' ? 'stop' : 'play'}
                        size={14}
                        color={colors.primary}
                      />
                      <Text
                        style={[
                          typography.buttonSmall,
                          { color: colors.primary, marginLeft: spacing.xs },
                        ]}
                      >
                        {audio.status === 'playing' ? 'Zatrzymaj' : 'Odtwórz'}
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[
                        styles.audioActionButton,
                        {
                          backgroundColor: colors.statusErrorSoft,
                          borderRadius: radii.pill,
                          paddingVertical: spacing.xs,
                          paddingHorizontal: spacing.ms,
                        },
                      ]}
                      onPress={audio.deleteRecording}
                      activeOpacity={0.7}
                    >
                      <Icon name="close" size={14} color={colors.statusError} />
                      <Text
                        style={[
                          typography.buttonSmall,
                          { color: colors.statusError, marginLeft: spacing.xs },
                        ]}
                      >
                        Usuń
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            </View>

            {/* ── Text note ── */}
            <TextField
              placeholder="Dodaj tekstową notatkę (opcjonalnie)"
              value={textNote}
              onChangeText={setTextNote}
              multiline
              numberOfLines={3}
            />
          </View>
        </ScrollView>

        {/* ── Bottom action bar ── */}
        <View
          style={[
            styles.bottomBar,
            {
              paddingHorizontal: spacing.screenPadding,
              paddingVertical: spacing.ms,
              backgroundColor: colors.surface,
              borderTopWidth: 1,
              borderTopColor: colors.border,
            },
          ]}
        >
          {/* Thumbnail (left) */}
          <View
            style={[
              styles.thumbnail,
              {
                width: 48,
                height: 48,
                borderRadius: radii.md,
                backgroundColor: hasPhoto ? colors.primarySoft : colors.surfaceVariant,
                borderWidth: 1,
                borderColor: colors.border,
              },
            ]}
          >
            {hasPhoto ? (
              <Icon name="image" size={24} color={colors.primary} />
            ) : (
              <Icon name="camera" size={20} color={colors.textMuted} />
            )}
          </View>

          {/* Center – capture button + label */}
          <View style={styles.captureCenter}>
            <TouchableOpacity
              style={[
                styles.shutterButton,
                {
                  width: 64,
                  height: 64,
                  borderRadius: 32,
                  backgroundColor: colors.surface,
                  borderWidth: 3,
                  borderColor: colors.primary,
                  ...shadows.md,
                },
              ]}
              onPress={takePhoto}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={CAPTURE_COPY[mode]}
            >
              <View
                style={{
                  width: 52,
                  height: 52,
                  borderRadius: 26,
                  backgroundColor: colors.primary,
                }}
              />
            </TouchableOpacity>
            <Text
              style={[
                typography.caption,
                {
                  color: colors.textSecondary,
                  marginTop: spacing.xs,
                  textAlign: 'center',
                },
              ]}
              numberOfLines={1}
            >
              {CAPTURE_COPY[mode]}
            </Text>
          </View>

          {/* Right – "Dalej" button */}
          <TouchableOpacity
            style={[
              styles.nextButton,
              {
                width: 48,
                height: 48,
                borderRadius: 24,
                backgroundColor: canProceed ? colors.primary : colors.disabledBg,
                ...shadows.sm,
              },
            ]}
            onPress={handleNext}
            disabled={!canProceed}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Dalej"
          >
            <Icon
              name="forward"
              size={24}
              color={canProceed ? colors.textOnPrimary : colors.disabled}
            />
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
};

// ─────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  cameraPreview: {
    aspectRatio: 4 / 3,
    width: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  previewContent: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  audioSection: {},
  audioRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  micCircle: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  waveformBar: {},
  audioActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  audioActionButton: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  thumbnail: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  captureCenter: {
    alignItems: 'center',
  },
  shutterButton: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  nextButton: {
    justifyContent: 'center',
    alignItems: 'center',
  },
});

