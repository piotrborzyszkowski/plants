import React, { useState } from 'react';
import { View, Text, TextInput, StyleSheet, TextInputProps } from 'react-native';
import { useTheme } from '../theme';

interface TextFieldProps extends Omit<TextInputProps, 'style'> {
  /** Label shown above the input */
  label?: string;
  /** Error message shown below the input */
  error?: string;
  /** Multi-line textarea mode */
  multiline?: boolean;
  /** Number of visible lines for multiline */
  numberOfLines?: number;
}

export const TextField: React.FC<TextFieldProps> = ({
  label,
  error,
  multiline = false,
  numberOfLines = 4,
  ...inputProps
}) => {
  const { colors, typography, spacing, radii } = useTheme();
  const [focused, setFocused] = useState(false);

  const borderColor = error
    ? colors.statusError
    : focused
      ? colors.borderFocused
      : colors.border;

  return (
    <View style={styles.wrapper}>
      {/* `!!` rather than a bare `&&`: an empty string is falsy but is
          still rendered, and React Native has no way to display a string
          outside a <Text> — on web it warns, on native it throws. The
          callers here pass `''` for "no error" constantly. */}
      {!!label && (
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
          {label}
        </Text>
      )}

      <TextInput
        {...inputProps}
        multiline={multiline}
        numberOfLines={multiline ? numberOfLines : 1}
        onFocus={(e) => {
          setFocused(true);
          inputProps.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          inputProps.onBlur?.(e);
        }}
        placeholderTextColor={colors.textMuted}
        style={[
          typography.body,
          {
            color: colors.text,
            backgroundColor: colors.surface,
            borderWidth: 1,
            borderColor,
            borderRadius: radii.lg,
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.ms,
          },
          multiline && {
            minHeight: numberOfLines * 22,
            textAlignVertical: 'top',
          },
        ]}
      />

      {!!error && (
        <Text
          style={[
            typography.caption,
            { color: colors.statusError, marginTop: spacing.xs },
          ]}
        >
          {error}
        </Text>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
  },
});

