// The colours for the current appearance: the saved choice (More, Help and about), else the phone's
// setting.

import { useColorScheme } from 'react-native';

import { palettes, tones, type Palette, type Scheme, type ToneColors } from '../theme';
import { useAppearance } from './appearance';

export function useTheme(): { scheme: Scheme; colors: Palette; tone: ToneColors } {
  const choice = useAppearance();
  const phone = useColorScheme();
  const scheme: Scheme = (choice === 'system' ? phone : choice) === 'dark' ? 'dark' : 'light';
  return { scheme, colors: palettes[scheme], tone: tones[scheme] };
}
