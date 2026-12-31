// The one text component. It picks the font for the language (system for English, bundled Noto
// Sans Devanagari for Hindi), sets a line height that does not clip Devanagari, and caps font
// scaling so a large system setting does not break a row.

import { useTranslation } from 'react-i18next';
import { Text as RNText, type StyleProp, type TextProps, type TextStyle } from 'react-native';

import { fonts, lineHeight, maxFontScale, type } from '../theme';
import { useTheme } from './useTheme';

export type TextVariant = keyof typeof type;

/** Font for the current language. TextInput uses it too, so typed text matches. */
export function useFontStyle(bold = false): TextStyle {
  const { i18n } = useTranslation();
  if (i18n.language === 'hi') return { fontFamily: bold ? fonts.hindiBold : fonts.hindi };
  return bold ? { fontWeight: '700' } : {};
}

export interface AppTextProps extends TextProps {
  variant?: TextVariant;
  bold?: boolean;
  color?: string;
  style?: StyleProp<TextStyle>;
}

export function Text({ variant = 'body', bold = false, color, style, ...rest }: AppTextProps) {
  const size = type[variant];
  const { colors } = useTheme();
  return (
    <RNText
      maxFontSizeMultiplier={maxFontScale}
      // Android: a title that wraps splits into lines of near-equal length.
      textBreakStrategy={variant === 'title' ? 'balanced' : undefined}
      {...rest}
      style={[{ color: color ?? colors.text, fontSize: size, lineHeight: lineHeight(size), fontVariant: ['tabular-nums'] }, useFontStyle(bold), style]}
    />
  );
}
