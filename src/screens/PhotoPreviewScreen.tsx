import React, { useCallback } from 'react';
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useTheme } from '../theme';
import { Icon } from '../components';
import type { RootStackScreenProps, CaptureData } from '../navigation/types';

type Props = RootStackScreenProps<'PhotoPreview'>;

export const PhotoPreviewScreen: React.FC<Props> = () => {
  const { colors, typography, spacing, radii, shadows } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();

  const { photoUri, mode } = route.params ?? {};

  const handleRetake = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handleUsePhoto = useCallback(() => {
    if (!photoUri) return;

    const captureData: CaptureData = {
      mode: mode ?? 'have',
      photo: photoUri,
      audioNote: null,
      textNote: '',
    };

    if (mode === 'have') {
      navigation.navigate('Analysis', { captureData });
    } else {
      navigation.navigate('AddPlant', { captureData });
    }
  }, [photoUri, mode, navigation]);

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: '#000',
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
        },
      ]}
    >
      {/* Photo preview */}
      <View
        style={[
          styles.previewContainer,
          { padding: spacing.md },
        ]}
      >
        <View
          style={[
            styles.imageWrapper,
            {
              borderRadius: radii.xl,
              overflow: 'hidden',
              ...shadows.lg,
            },
          ]}
        >
          {photoUri ? (
            <Image
              source={{ uri: photoUri }}
              style={styles.previewImage}
              resizeMode="cover"
            />
          ) : (
            <View style={[styles.previewImage, styles.placeholderImage]}>
              <Icon name="image" size={48} color="rgba(255,255,255,0.3)" />
              <Text
                style={[
                  typography.bodySmall,
                  { color: 'rgba(255,255,255,0.5)', marginTop: spacing.sm },
                ]}
              >
                No photo available
              </Text>
            </View>
          )}
        </View>
      </View>

      {/* Action buttons */}
      <View
        style={[
          styles.actionsContainer,
          {
            paddingHorizontal: spacing.xl,
            paddingBottom: spacing.xl,
            gap: spacing.md,
          },
        ]}
      >
        {/* Retake button */}
        <TouchableOpacity
          style={[
            styles.actionButton,
            {
              backgroundColor: 'rgba(255,255,255,0.15)',
              borderRadius: radii.pill,
              paddingVertical: spacing.md,
            },
          ]}
          onPress={handleRetake}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Retake photo"
        >
          <Icon name="retry" size={20} color="#FFFFFF" />
          <Text
            style={[
              typography.button,
              { color: '#FFFFFF', marginLeft: spacing.sm },
            ]}
          >
            Retake
          </Text>
        </TouchableOpacity>

        {/* Use photo button */}
        <TouchableOpacity
          style={[
            styles.actionButton,
            {
              backgroundColor: colors.primary,
              borderRadius: radii.pill,
              paddingVertical: spacing.md,
              ...shadows.md,
            },
          ]}
          onPress={handleUsePhoto}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Use this photo"
        >
          <Icon name="check" size={20} color={colors.textOnPrimary} />
          <Text
            style={[
              typography.button,
              { color: colors.textOnPrimary, marginLeft: spacing.sm },
            ]}
          >
            Use Photo
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  previewContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  imageWrapper: {
    flex: 1,
    width: '100%',
  },
  previewImage: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  placeholderImage: {
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  actionsContainer: {
    flexDirection: 'row',
  },
  actionButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
});

