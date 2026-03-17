import React from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import { useTheme } from '../theme';
import { Icon } from './Icon';

export type AddPlantMethod = 'camera' | 'voice' | 'manual';

interface AddPlantMethodSheetProps {
  visible: boolean;
  onClose: () => void;
  onSelect: (method: AddPlantMethod) => void;
}

export const AddPlantMethodSheet: React.FC<AddPlantMethodSheetProps> = ({
  visible,
  onClose,
  onSelect,
}) => {
  const { colors, typography, spacing, radii, shadows } = useTheme();

  const handleSelect = (method: AddPlantMethod) => {
    onClose();
    onSelect(method);
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <TouchableOpacity
        style={[styles.overlay, { backgroundColor: colors.overlay }]}
        activeOpacity={1}
        onPress={onClose}
      >
        <TouchableOpacity
          activeOpacity={1}
          onPress={() => {}}
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              borderTopLeftRadius: radii.xl,
              borderTopRightRadius: radii.xl,
              paddingHorizontal: spacing.lg,
              paddingTop: spacing.lg,
              paddingBottom: spacing.xxl,
            },
          ]}
        >
          {/* Handle indicator */}
          <View
            style={[
              styles.handle,
              { backgroundColor: colors.border },
            ]}
          />

          <Text
            style={[
              typography.h2,
              { color: colors.text, marginBottom: spacing.sm },
            ]}
          >
            Add a plant
          </Text>
          <Text
            style={[
              typography.bodySmall,
              { color: colors.textSecondary, marginBottom: spacing.lg },
            ]}
          >
            Choose how you'd like to get started
          </Text>

          {/* Camera — primary / default option */}
          <TouchableOpacity
            style={[
              styles.option,
              {
                backgroundColor: colors.primary,
                borderRadius: radii.lg,
                padding: spacing.md,
                marginBottom: spacing.sm,
                ...shadows.sm,
              },
            ]}
            onPress={() => handleSelect('camera')}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Use camera to add plant"
          >
            <View
              style={[
                styles.optionIcon,
                {
                  backgroundColor: 'rgba(255,255,255,0.2)',
                  borderRadius: radii.md,
                },
              ]}
            >
              <Icon name="camera" size={24} color={colors.textOnPrimary} />
            </View>
            <View style={styles.optionText}>
              <Text
                style={[
                  typography.h3,
                  { color: colors.textOnPrimary },
                ]}
              >
                Use camera
              </Text>
              <Text
                style={[
                  typography.bodySmall,
                  { color: 'rgba(255,255,255,0.8)', marginTop: 2 },
                ]}
              >
                Take a photo to identify your plant
              </Text>
            </View>
            <Icon name="arrowRight" size={20} color={colors.textOnPrimary} />
          </TouchableOpacity>

          {/* Voice only */}
          <TouchableOpacity
            style={[
              styles.option,
              {
                backgroundColor: colors.surfaceVariant,
                borderRadius: radii.lg,
                padding: spacing.md,
                marginBottom: spacing.sm,
                borderWidth: 1,
                borderColor: colors.border,
              },
            ]}
            onPress={() => handleSelect('voice')}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Record a voice note to describe your plant"
          >
            <View
              style={[
                styles.optionIcon,
                {
                  backgroundColor: colors.primarySoft,
                  borderRadius: radii.md,
                },
              ]}
            >
              <Icon name="mic" size={24} color={colors.primary} />
            </View>
            <View style={styles.optionText}>
              <Text style={[typography.h3, { color: colors.text }]}>
                Voice only
              </Text>
              <Text
                style={[
                  typography.bodySmall,
                  { color: colors.textSecondary, marginTop: 2 },
                ]}
              >
                Describe your plant with a voice note
              </Text>
            </View>
            <Icon name="arrowRight" size={20} color={colors.textMuted} />
          </TouchableOpacity>

          {/* Type manually */}
          <TouchableOpacity
            style={[
              styles.option,
              {
                backgroundColor: colors.surfaceVariant,
                borderRadius: radii.lg,
                padding: spacing.md,
                borderWidth: 1,
                borderColor: colors.border,
              },
            ]}
            onPress={() => handleSelect('manual')}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Type plant details manually"
          >
            <View
              style={[
                styles.optionIcon,
                {
                  backgroundColor: colors.primarySoft,
                  borderRadius: radii.md,
                },
              ]}
            >
              <Icon name="edit" size={24} color={colors.primary} />
            </View>
            <View style={styles.optionText}>
              <Text style={[typography.h3, { color: colors.text }]}>
                Type manually
              </Text>
              <Text
                style={[
                  typography.bodySmall,
                  { color: colors.textSecondary, marginTop: 2 },
                ]}
              >
                Enter plant details by hand
              </Text>
            </View>
            <Icon name="arrowRight" size={20} color={colors.textMuted} />
          </TouchableOpacity>
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    // styles applied inline
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    marginBottom: 20,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  optionIcon: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  optionText: {
    flex: 1,
  },
});

