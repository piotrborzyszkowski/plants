import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  Image,
  Modal,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { useTheme } from '../theme';
import { Icon } from './Icon';
import { usePhotoPicker } from '../hooks/usePhotoPicker';

/**
 * An optional photo attachment.
 *
 * Deliberately quiet: a single row that opens the standard
 * take-photo / choose-from-library sheet, rather than a camera taking
 * over the screen. Photos here are worth having and never required, and
 * the control's weight should say so.
 *
 * Whatever comes back is already durable — {@link usePhotoPicker} runs
 * it through the photo store — so callers can persist the URI directly.
 */
interface Props {
  value: string | null;
  onChange: (uri: string | null) => void;
  /** The row's label when empty. */
  label?: string;
  /** One line under the label, when there is something worth adding. */
  hint?: string;
  /** `tile` is the larger dashed placeholder, for when it is the point. */
  variant?: 'row' | 'tile';
  /**
   * Open the sheet on mount and render no trigger of its own — for
   * callers that already have their own tappable surface.
   */
  autoOpen?: boolean;
  /** Called when the sheet closes without a photo. */
  onDismiss?: () => void;
}

export const PhotoPickerField: React.FC<Props> = ({
  value,
  onChange,
  label = 'Add a photo',
  hint,
  variant = 'row',
  autoOpen = false,
  onDismiss,
}) => {
  const { colors, typography, spacing, radii } = useTheme();
  const { isBusy, takePhoto, pickPhoto } = usePhotoPicker();
  const [sheetOpen, setSheetOpen] = useState(autoOpen);

  useEffect(() => {
    if (autoOpen) setSheetOpen(true);
  }, [autoOpen]);

  const closeSheet = () => {
    setSheetOpen(false);
    onDismiss?.();
  };

  const choose = async (source: 'camera' | 'library') => {
    setSheetOpen(false);
    const uri = source === 'camera' ? await takePhoto() : await pickPhoto();
    // A cancelled picker must not clear a photo the user already had.
    if (uri) onChange(uri);
    else onDismiss?.();
  };

  const renderSheet = () => (
    <Modal
      visible={sheetOpen}
      transparent
      animationType="slide"
      onRequestClose={closeSheet}
    >
      <TouchableOpacity
        style={styles.sheetOverlay}
        activeOpacity={1}
        onPress={closeSheet}
      >
        <TouchableOpacity
          activeOpacity={1}
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              borderTopLeftRadius: radii.xl,
              borderTopRightRadius: radii.xl,
              padding: spacing.lg,
              gap: spacing.sm,
            },
          ]}
        >
          {[
            { key: 'camera' as const, icon: 'camera' as const, label: 'Take photo' },
            { key: 'library' as const, icon: 'image' as const, label: 'Choose from library' },
          ].map((option) => (
            <TouchableOpacity
              key={option.key}
              style={[styles.sheetRow, { paddingVertical: spacing.md, gap: spacing.md }]}
              onPress={() => choose(option.key)}
              accessibilityRole="button"
              accessibilityLabel={option.label}
            >
              <Icon name={option.icon} size={22} color={colors.primary} />
              <Text style={[typography.body, { color: colors.text }]}>{option.label}</Text>
            </TouchableOpacity>
          ))}

          <TouchableOpacity
            style={[styles.sheetRow, { paddingVertical: spacing.md, justifyContent: 'center' }]}
            onPress={closeSheet}
            accessibilityRole="button"
          >
            <Text style={[typography.body, { color: colors.textSecondary }]}>Cancel</Text>
          </TouchableOpacity>
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );

  // ── With a photo: thumbnail, replace, remove ──

  if (value) {
    return (
      <>
        <View style={[styles.filledRow, { gap: spacing.md }]}>
          <Image
            source={{ uri: value }}
            style={[styles.thumbnail, { borderRadius: radii.md }]}
            resizeMode="cover"
          />
          <View style={{ flex: 1 }}>
            <Text style={[typography.bodySmall, { color: colors.text }]}>{label}</Text>
            <View style={[styles.actionRow, { gap: spacing.md, marginTop: spacing.xs }]}>
              <TouchableOpacity
                onPress={() => setSheetOpen(true)}
                accessibilityRole="button"
                accessibilityLabel="Replace photo"
              >
                <Text style={[typography.caption, { color: colors.primary }]}>Replace</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => onChange(null)}
                accessibilityRole="button"
                accessibilityLabel="Remove photo"
              >
                <Text style={[typography.caption, { color: colors.textSecondary }]}>
                  Remove
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
        {renderSheet()}
      </>
    );
  }

  // ── Empty: a quiet row, or a tile when the photo is the point ──

  // A caller with its own trigger wants only the sheet.
  if (autoOpen) return renderSheet();

  const isTile = variant === 'tile';

  return (
    <>
      <TouchableOpacity
        style={[
          isTile ? styles.tile : styles.emptyRow,
          {
            borderColor: colors.border,
            borderRadius: radii.lg,
            padding: isTile ? spacing.lg : spacing.ms,
            gap: spacing.sm,
            backgroundColor: isTile ? colors.surfaceVariant : 'transparent',
          },
        ]}
        onPress={() => setSheetOpen(true)}
        disabled={isBusy}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={label}
      >
        {isBusy ? (
          <ActivityIndicator size="small" color={colors.primary} />
        ) : (
          <Icon name="camera" size={isTile ? 28 : 20} color={colors.primary} />
        )}
        <View style={isTile ? styles.tileText : { flex: 1 }}>
          <Text
            style={[
              isTile ? typography.body : typography.bodySmall,
              { color: isTile ? colors.text : colors.primary, fontWeight: '500' },
            ]}
          >
            {label}
          </Text>
          {!!hint && (
            <Text
              style={[
                typography.caption,
                {
                  color: colors.textMuted,
                  marginTop: 2,
                  textAlign: isTile ? 'center' : 'left',
                },
              ]}
            >
              {hint}
            </Text>
          )}
        </View>
      </TouchableOpacity>
      {renderSheet()}
    </>
  );
};

const styles = StyleSheet.create({
  emptyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  tile: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  tileText: {
    alignItems: 'center',
  },
  filledRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  thumbnail: {
    width: 56,
    height: 56,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  sheetOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  sheet: {
    width: '100%',
  },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
});
