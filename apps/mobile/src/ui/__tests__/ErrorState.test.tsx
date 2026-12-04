import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import i18n from '../../i18n';
import { palettes, tones } from '../../theme';
import { ErrorState } from '../ErrorState';
import { contrast } from '../test-support/contrast';
import { colourOf, inBothSchemes } from '../test-support/scheme';

describe('ErrorState', () => {
  it('says what went wrong, offers Try again, and reassures', async () => {
    const onRetry = jest.fn();
    await render(<ErrorState message="Could not read your sites." onRetry={onRetry} />);
    expect(screen.getByText('Could not read your sites.')).toBeTruthy();
    expect(screen.getByText(/Nothing you saved is lost/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('takes its own hint', async () => {
    await render(<ErrorState message="No luck." hint="Check your signal." onRetry={jest.fn()} />);
    expect(screen.getByText('Check your signal.')).toBeTruthy();
    expect(screen.queryByText(/Nothing you saved is lost/)).toBeNull();
  });

  it('is announced politely', async () => {
    await render(<ErrorState message="No luck." onRetry={jest.fn()} />);
    expect(screen.getByText('No luck.').parent!.parent!.props.accessibilityLiveRegion).toBe('polite');
  });

  it('writes the sentence in the attention colour of each appearance, with AA contrast on the ground and the card', async () => {
    const colours = await inBothSchemes(
      () => render(<ErrorState message="No luck." onRetry={jest.fn()} />),
      () => colourOf(screen.getByText('No luck.')),
    );
    expect(colours).toEqual({ light: tones.light.attention.text, dark: tones.dark.attention.text });
    for (const scheme of ['light', 'dark'] as const) {
      for (const background of [palettes[scheme].ground, palettes[scheme].card]) {
        expect(contrast(tones[scheme].attention.text, background)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('keeps the Retry button at least 48 dp tall', async () => {
    await render(<ErrorState message="No luck." onRetry={jest.fn()} />);
    const style = StyleSheet.flatten(screen.getByRole('button', { name: 'Try again' }).props.style);
    expect(style.minHeight).toBeGreaterThanOrEqual(48);
  });

  it('reads in Hindi', async () => {
    await i18n.changeLanguage('hi');
    await render(<ErrorState message="साइट नहीं पढ़ सके।" onRetry={jest.fn()} />);
    expect(screen.getByRole('button', { name: 'फिर कोशिश करें' })).toBeTruthy();
    await screen.unmount();
    await i18n.changeLanguage('en');
  });
});
