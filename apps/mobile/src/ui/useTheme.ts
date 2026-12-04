// The colours for the current appearance. It follows the phone's setting. While app.json locks the
// app to light (until the last Android UI PR), useColorScheme() always reports light.

import { useColorScheme } from 'react-native';

import { palettes, tones, type Palette, type Scheme, type ToneColors } from '../theme';

export function useTheme(): { scheme: Scheme; colors: Palette; tone: ToneColors } {
  const scheme: Scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  return { scheme, colors: palettes[scheme], tone: tones[scheme] };
}
