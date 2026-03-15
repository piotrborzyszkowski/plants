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

  const handleCancel = () => {
    navigation.goBack();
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
                </View>
              ) : (
                // No photo – show "no image" placeholder (matches mockup)
                <View style={styles.previewContent}>
                  <Text style={{ fontSize: 72, color: colors.textMuted, opacity: 0.6 }}>
                    🖼
                  </Text>
                  <View style={styles.noImageSlash}>
                    <View
                      style={[
                        styles.slashLine,
                        { backgroundColor: colors.textMuted },
                      ]}
                    />
                  </View>
                </View>
              )}
            </View>
          </View>

          {/* ── Notes section ── */}
          <View style={{ paddingHorizontal: spacing.screenPadding }}>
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

            {/* ── Idle: mic button + text field side by side ── */}
            {audio.status === 'idle' && (
              <View style={styles.notesRow}>
                {/* Mic button (left) */}
                <TouchableOpacity
                  style={styles.micColumn}
                  onPress={handleAudioPress}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel="Nagraj notatkę audio"
                >
                  <View
                    style={[
                      styles.micCircleLarge,
                      {
                        borderWidth: 2,
                        borderColor: colors.border,
                        backgroundColor: colors.surface,
                      },
                    ]}
                  >
                    <Icon name="mic" size={32} color={colors.textMuted} />
                  </View>
                  <Text
                    style={[
                      typography.caption,
                      { color: colors.textSecondary, marginTop: spacing.xs },
                    ]}
                  >
                    Nagraj notatkę
                  </Text>
                </TouchableOpacity>

                {/* Text field (right) */}
                <View style={styles.textFieldWrapper}>
                  <TextField
                    placeholder="Dodaj tekstową notatkę (opcjonalnie)"
                    value={textNote}
                    onChangeText={setTextNote}
                    multiline
                    numberOfLines={3}
                  />
                </View>
              </View>
            )}

            {/* ── Recording state ── */}
            {audio.status === 'recording' && (
              <View>
                <TouchableOpacity
                  style={[
                    styles.audioCard,
                    {
                      backgroundColor: colors.surface,
                      borderRadius: radii.lg,
                      borderWidth: 1,
                      borderColor: colors.statusError,
                      padding: spacing.md,
                      marginBottom: spacing.ms,
                    },
                  ]}
                  onPress={handleAudioPress}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel="Zatrzymaj nagrywanie"
                >
                  <View style={styles.audioRow}>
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
                  </View>
                </TouchableOpacity>
                <TextField
                  placeholder="Dodaj tekstową notatkę (opcjonalnie)"
                  value={textNote}
                  onChangeText={setTextNote}
                  multiline
                  numberOfLines={3}
                />
              </View>
            )}

            {/* ── Recorded / Playing state ── */}
            {(audio.status === 'recorded' || audio.status === 'playing') && (
              <View>
                <View
                  style={[
                    styles.audioCard,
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
                  {/* Waveform bar */}
                  <View
                    style={[
                      styles.waveformBar,
                      {
                        backgroundColor: colors.primarySoft,
                        borderRadius: radii.sm,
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

                  {/* Play/Delete actions */}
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
                <TextField
                  placeholder="Dodaj tekstową notatkę (opcjonalnie)"
                  value={textNote}
                  onChangeText={setTextNote}
                  multiline
                  numberOfLines={3}
                />
              </View>
            )}
          </View>
        </ScrollView>

        {/* ── Bottom action bar ── */}
        <View
          style={[
            styles.bottomBar,
            {
              paddingHorizontal: spacing.screenPadding,
              paddingTop: spacing.ms,
              paddingBottom: spacing.md,
              backgroundColor: colors.surface,
              borderTopWidth: 1,
              borderTopColor: colors.border,
            },
          ]}
        >
          {/* Left – Cancel (X) button */}
          <TouchableOpacity
            style={[
              styles.cancelButton,
              {
                width: 48,
                height: 48,
                borderRadius: radii.md,
                backgroundColor: colors.surfaceVariant,
                borderWidth: 1,
                borderColor: colors.border,
              },
            ]}
            onPress={handleCancel}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Anuluj"
          >
            <Icon name="close" size={20} color={colors.textMuted} />
          </TouchableOpacity>

          {/* Center – shutter button + label */}
          <View style={styles.captureCenter}>
            <TouchableOpacity
              style={[
                styles.shutterButton,
                {
                  width: 72,
                  height: 72,
                  borderRadius: 36,
                  backgroundColor: colors.primary,
                  ...shadows.md,
                },
              ]}
              onPress={takePhoto}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={CAPTURE_COPY[mode]}
            >
              {/* White ring inside */}
              <View
                style={{
                  width: 58,
                  height: 58,
                  borderRadius: 29,
                  borderWidth: 3,
                  borderColor: colors.textOnPrimary,
                  backgroundColor: 'transparent',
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

          {/* Right – "→ Dalej" rounded rectangle button */}
          <TouchableOpacity
            style={[
              styles.nextButton,
              {
                backgroundColor: canProceed ? colors.primary : colors.disabledBg,
                borderRadius: radii.md,
                paddingVertical: spacing.ms,
                paddingHorizontal: spacing.md,
                flexDirection: 'row',
                alignItems: 'center',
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
              size={18}
              color={canProceed ? colors.textOnPrimary : colors.disabled}
            />
            <Text
              style={[
                typography.button,
                {
                  color: canProceed ? colors.textOnPrimary : colors.disabled,
                  marginLeft: spacing.xs,
                },
              ]}
            >
              Dalej
            </Text>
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
  noImageSlash: {
    position: 'absolute',
    width: 80,
    height: 80,
    justifyContent: 'center',
    alignItems: 'center',
  },
  slashLine: {
    width: 100,
    height: 3,
    borderRadius: 2,
    transform: [{ rotate: '-45deg' }],
  },
  notesRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  micColumn: {
    alignItems: 'center',
    marginRight: 12,
  },
  micCircleLarge: {
    width: 72,
    height: 72,
    borderRadius: 36,
    justifyContent: 'center',
    alignItems: 'center',
  },
  textFieldWrapper: {
    flex: 1,
  },
  audioCard: {},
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
  cancelButton: {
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
  nextButton: {},
});

