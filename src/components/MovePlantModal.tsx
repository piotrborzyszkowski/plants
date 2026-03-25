/**
 * MovePlantModal
 *
 * Handles the full "move a multi-plant record" interaction as defined in the
 * plant quantity spec:
 *
 *   Stage 1 — "Move all" vs "Move some"
 *   Stage 2 — (only when quantity is explicit and user chose "Move some")
 *             Numeric input for how many plants to move.
 *
 * The component performs the actual data operations via DataContext and calls
 * `onComplete` when done so the caller can show success feedback.
 */

import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useTheme } from '../theme';
import { useData } from '../data';
import { TextField } from './TextField';
import { Button } from './Button';
import { environment } from '../config';
import type { Plant } from '../models';

interface MovePlantModalProps {
  visible: boolean;
  /** The plant being moved (must be in quantityMode === 'multiple'). */
  plant: Plant;
  /** Target area for the move. */
  targetAreaId: string;
  onClose: () => void;
  /** Called after the move/copy/split operation completes successfully. */
  onComplete: () => void;
}

type Stage = 'choose' | 'enter-count';

export const MovePlantModal: React.FC<MovePlantModalProps> = ({
  visible,
  plant,
  targetAreaId,
  onClose,
  onComplete,
}) => {
  const { colors, typography, spacing, radii } = useTheme();
  const { editPlant, copyPlant } = useData();

  const [stage, setStage] = useState<Stage>('choose');
  const [countText, setCountText] = useState('');
  const [countError, setCountError] = useState('');
  const [busy, setBusy] = useState(false);

  const explicitCount = plant.quantity; // null = unspecified

  // ── Reset state when modal opens / closes ──

  const handleClose = useCallback(() => {
    setStage('choose');
    setCountText('');
    setCountError('');
    onClose();
  }, [onClose]);

  // ── Stage 1: Move all ──

  const handleMoveAll = useCallback(async () => {
    setBusy(true);
    try {
      await editPlant(plant.id, { areaId: targetAreaId });
      onComplete();
      handleClose();
    } catch (err) {
      console.error('[MovePlantModal] Move all failed:', err);
    } finally {
      setBusy(false);
    }
  }, [plant.id, targetAreaId, editPlant, onComplete, handleClose]);

  // ── Stage 1: Move some ──

  const handleMoveSome = useCallback(() => {
    if (explicitCount == null) {
      // Case B — unspecified count: just copy and leave original untouched.
      handleCopyOnly();
    } else {
      // Case C — explicit count: ask how many.
      setStage('enter-count');
    }
  }, [explicitCount]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Case B: copy (no explicit count) ──

  const handleCopyOnly = useCallback(async () => {
    setBusy(true);
    try {
      await copyPlant(plant.id, {
        areaId: targetAreaId,
        quantityMode: 'multiple',
        quantity: null,
      });
      onComplete();
      handleClose();
    } catch (err) {
      console.error('[MovePlantModal] Copy failed:', err);
    } finally {
      setBusy(false);
    }
  }, [plant.id, targetAreaId, copyPlant, onComplete, handleClose]);

  // ── Stage 2: Confirm count and execute split / move-all ──

  const handleConfirmCount = useCallback(async () => {
    const N = explicitCount!; // guarded: only reachable when explicit count exists
    const M = parseInt(countText.trim(), 10);

    if (isNaN(M) || !Number.isInteger(M) || M < 1) {
      setCountError('Enter at least 1 plant.');
      return;
    }

    // Clamp to N per spec (defence against edge cases / race conditions).
    const clamped = Math.min(M, N);

    setCountError('');
    setBusy(true);

    try {
      if (clamped >= N) {
        // Move all.
        await editPlant(plant.id, { areaId: targetAreaId });
      } else {
        // Split: copy M plants to target, leave N - M in original area.
        const remaining = N - clamped;

        // Create copy in target area first; if this fails we leave original unchanged.
        await copyPlant(plant.id, {
          areaId: targetAreaId,
          quantityMode: 'multiple',
          quantity: clamped,
        });

        // Reduce original quantity. If remaining == 1 switch to single mode.
        await editPlant(plant.id, {
          quantityMode: remaining === 1 ? 'single' : 'multiple',
          quantity: remaining === 1 ? null : remaining,
        });
      }

      onComplete();
      handleClose();
    } catch (err) {
      console.error('[MovePlantModal] Split failed:', err);
    } finally {
      setBusy(false);
    }
  }, [explicitCount, countText, plant.id, targetAreaId, editPlant, copyPlant, onComplete, handleClose]);

  // ── Render ──

  const quantityLabel =
    explicitCount != null
      ? `${explicitCount} plants`
      : 'multiple plants (count not specified)';

  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent
      onRequestClose={handleClose}
    >
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <TouchableOpacity
          style={[styles.overlay, { backgroundColor: colors.overlay }]}
          activeOpacity={1}
          onPress={busy ? undefined : handleClose}
        >
          <TouchableOpacity
            activeOpacity={1}
            onPress={() => {}}
            style={[
              styles.card,
              {
                backgroundColor: colors.surface,
                borderRadius: radii.xl,
                padding: spacing.lg,
                margin: spacing.lg,
              },
            ]}
          >
            {/* ── Stage 1: Choose move type ── */}
            {stage === 'choose' && (
              <>
                <Text style={[typography.h2, { color: colors.text, marginBottom: spacing.sm }]}>
                  How many plants do you want to move?
                </Text>
                <Text
                  style={[
                    typography.body,
                    { color: colors.textSecondary, marginBottom: spacing.lg, lineHeight: 22 },
                  ]}
                >
                  <Text style={{ fontWeight: '600', color: colors.text }}>{plant.name}</Text>
                  {' '}represents {quantityLabel}. Choose whether to move them all or only some of them.
                </Text>

                <View style={{ gap: spacing.sm }}>
                  <Button
                    variant="primary"
                    label="Move all"
                    onPress={handleMoveAll}
                    disabled={busy}
                  />
                  <Button
                    variant="secondary"
                    label="Move some"
                    onPress={handleMoveSome}
                    disabled={busy}
                  />
                </View>

                {busy && (
                  <View style={[styles.busyRow, { marginTop: spacing.md }]}>
                    <ActivityIndicator size="small" color={colors.primary} />
                    <Text
                      style={[
                        typography.bodySmall,
                        { color: colors.textSecondary, marginLeft: spacing.sm },
                      ]}
                    >
                      Moving…
                    </Text>
                  </View>
                )}
              </>
            )}

            {/* ── Stage 2: Enter count ── */}
            {stage === 'enter-count' && explicitCount != null && (
              <>
                <Text style={[typography.h2, { color: colors.text, marginBottom: spacing.sm }]}>
                  How many plants to move?
                </Text>
                <Text
                  style={[
                    typography.body,
                    { color: colors.textSecondary, marginBottom: spacing.lg, lineHeight: 22 },
                  ]}
                >
                  <Text style={{ fontWeight: '600', color: colors.text }}>{plant.name}</Text>
                  {' '}represents{' '}
                  <Text style={{ fontWeight: '600', color: colors.text }}>{explicitCount}</Text>
                  {' '}plants. Enter how many you want to move.
                </Text>

                <TextField
                  label="Number to move"
                  placeholder={`1 – ${explicitCount}`}
                  value={countText}
                  onChangeText={(text) => {
                    setCountText(text.replace(/[^0-9]/g, ''));
                    setCountError('');
                  }}
                  error={countError}
                  keyboardType="number-pad"
                  autoFocus
                />

                <View style={[{ gap: spacing.sm, marginTop: spacing.lg }]}>
                  <Button
                    variant="primary"
                    label={busy ? 'Moving…' : 'Confirm'}
                    onPress={handleConfirmCount}
                    disabled={busy}
                  />
                  <Button
                    variant="text"
                    label="Back"
                    onPress={() => {
                      setStage('choose');
                      setCountText('');
                      setCountError('');
                    }}
                    disabled={busy}
                  />
                </View>
              </>
            )}
          </TouchableOpacity>
        </TouchableOpacity>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  overlay: {
    flex: 1,
    justifyContent: 'center',
  },
  card: {
    // inline styles applied
  },
  busyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
