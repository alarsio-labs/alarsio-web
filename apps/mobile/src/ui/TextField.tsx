// A labelled input: label above, a box that shows focus, and an `attention` border and message on error.
// A field that cannot be edited (editable={false}) is drawn flat, not as a white box.

import { useState, type Ref } from 'react';
import { StyleSheet, TextInput, View, type TextInputInstance, type TextInputProps } from 'react-native';

import { maxFontScale, radius, space, type, lineHeight } from '../theme';
import { Text, useFontStyle } from './Text';
import { useTheme } from './useTheme';

export interface TextFieldProps extends Omit<TextInputProps, 'style'> {
  label: string;
  error?: string;
  ref?: Ref<TextInputInstance>;
}

export function TextField({ label, error, onFocus, onBlur, ...rest }: TextFieldProps) {
  const font = useFontStyle();
  const { colors, tone } = useTheme();
  const [focused, setFocused] = useState(false);
  const locked = rest.editable === false;
  // A 2 px border on focus or error; the padding gives back the extra pixel so the text does not move.
  const thick = focused || Boolean(error);
  return (
    <View style={styles.wrap}>
      <Text variant="small" bold color={colors.muted}>
        {label}
      </Text>
      <TextInput
        accessibilityLabel={label}
        accessibilityState={{ disabled: locked }}
        placeholderTextColor={colors.field}
        maxFontSizeMultiplier={maxFontScale}
        {...rest}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        style={[
          styles.input,
          font,
          {
            backgroundColor: locked ? colors.ground : colors.card,
            borderColor: error ? tone.attention.text : locked ? colors.border : focused ? colors.focus : colors.field,
            borderWidth: thick ? 2 : 1,
            paddingHorizontal: thick ? space.md : space.md + 1,
            color: locked ? colors.muted : colors.text,
          },
          rest.multiline ? styles.multiline : null,
        ]}
      />
      {error ? (
        <Text variant="small" color={tone.attention.text} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.xs },
  input: {
    minHeight: 48,
    paddingVertical: space.sm,
    borderRadius: radius.input,
    fontSize: type.body,
    lineHeight: lineHeight(type.body),
  },
  multiline: { minHeight: 96, textAlignVertical: 'top' },
});
