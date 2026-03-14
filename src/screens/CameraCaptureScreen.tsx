import React from 'react';
import { View, Text } from 'react-native';
import { useTheme } from '../theme';
import { Screen, AppBar, Card, Button, Icon } from '../components';
import type { RootStackScreenProps } from '../navigation/types';

type Props = RootStackScreenProps<'CameraCapture'>;

export const CameraCaptureScreen: React.FC<Props> = ({ navigation }) => {
  const { colors, typography, spacing } = useTheme();

  return (
    <Screen>
      <AppBar
        title="Capture"
        onBack={() => navigation.goBack()}
      />
      <View
        style={{
          flex: 1,
          justifyContent: 'center',
          alignItems: 'center',
          paddingHorizontal: spacing.screenPadding,
        }}
      >
        <Card
          padding={spacing.xl}
          style={{ width: '100%', alignItems: 'center' }}
        >
          <Icon name="camera" size={64} color={colors.primary} />
          <Text
            style={[
              typography.h2,
              { color: colors.text, textAlign: 'center', marginTop: spacing.lg },
            ]}
          >
            Camera Capture
          </Text>
          <Text
            style={[
              typography.bodySmall,
              {
                color: colors.textSecondary,
                textAlign: 'center',
                marginTop: spacing.sm,
              },
            ]}
          >
            The camera capture flow will be implemented here.
          </Text>
          <View style={{ marginTop: spacing.lg }}>
            <Button
              variant="secondary"
              label="Go back"
              onPress={() => navigation.goBack()}
            />
          </View>
        </Card>
      </View>
    </Screen>
  );
};

