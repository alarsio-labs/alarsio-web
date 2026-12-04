import { render, screen } from '@testing-library/react-native';
import * as RN from 'react-native';
import { StyleSheet, type ViewStyle } from 'react-native';

import { palettes } from '../../theme';
import { MarkFields } from '../MarkFields';

const fields = (status: 'present' | 'absent') => (
  <MarkFields status={status} onStatus={jest.fn()} overtime="" onOvertime={jest.fn()} note="" onNote={jest.fn()} />
);
const chip = (name: string) => StyleSheet.flatten(screen.getByRole('button', { name }).props.style) as ViewStyle;

describe('MarkFields', () => {
  afterEach(() => jest.restoreAllMocks());

  it('fills the chosen status and leaves the others plain', async () => {
    await render(fields('present'));
    expect(chip('Present').backgroundColor).toBe(palettes.light.strong);
    expect(chip('Absent').backgroundColor).toBe(palettes.light.card);
  });

  it('uses the dark palette when the phone is dark', async () => {
    jest.spyOn(RN, 'useColorScheme').mockReturnValue('dark');
    await render(fields('absent'));
    expect(chip('Absent').backgroundColor).toBe(palettes.dark.strong);
    expect(chip('Present').backgroundColor).toBe(palettes.dark.card);
  });
});
