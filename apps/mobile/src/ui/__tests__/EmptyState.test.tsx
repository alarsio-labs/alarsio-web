import { fireEvent, render, screen } from '@testing-library/react-native';

import { palettes } from '../../theme';
import { EmptyState } from '../EmptyState';
import { contrast } from '../test-support/contrast';
import { colourOf, inBothSchemes } from '../test-support/scheme';

describe('EmptyState', () => {
  it('shows no button when there is no next step', async () => {
    await render(<EmptyState title="No sites yet" hint="Ask your manager." />);
    expect(screen.getByText('Ask your manager.')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows the next step as a button and runs it', async () => {
    const onPress = jest.fn();
    await render(<EmptyState title="No sites yet" action={{ label: 'Refresh', onPress }} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Refresh' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('draws the title and hint in the text and muted colours of each appearance', async () => {
    const colours = await inBothSchemes(
      () => render(<EmptyState title="No sites yet" hint="Ask your manager." />),
      () => ({ title: colourOf(screen.getByText('No sites yet')), hint: colourOf(screen.getByText('Ask your manager.')) }),
    );
    for (const scheme of ['light', 'dark'] as const) {
      expect(colours[scheme]).toEqual({ title: palettes[scheme].text, hint: palettes[scheme].muted });
    }
  });

  it.each(['light', 'dark'] as const)('has AA contrast for its hint and icon on the ground and the card in %s', (scheme) => {
    for (const background of [palettes[scheme].ground, palettes[scheme].card]) {
      expect(contrast(palettes[scheme].muted, background)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(palettes[scheme].text, background)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
