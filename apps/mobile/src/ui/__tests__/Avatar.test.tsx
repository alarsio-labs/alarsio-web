import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { palettes } from '../../theme';
import { Avatar, initialsOf } from '../Avatar';
import { colourOf, inBothSchemes } from '../test-support/scheme';

describe('initialsOf', () => {
  it.each([
    ['Asha Rao', 'AR'],
    ['asha', 'A'],
    ['  mohan  lal kumar ', 'ML'],
    ['asha.rao@example.com', 'AR'],
    ['site_lead@example.com', 'SL'],
    ['आशा राव', 'आर'],
    ['', '?'],
    ['@x.in', '?'],
  ])('%j gives %s', (label, initials) => {
    expect(initialsOf(label)).toBe(initials);
  });
});

describe('Avatar', () => {
  it('shows the initials, hidden from a screen reader', async () => {
    await render(<Avatar label="Asha Rao" />);
    expect(screen.getByText('AR', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByText('AR')).toBeNull();
  });

  it('is a circle of the size given', async () => {
    await render(<Avatar label="Asha Rao" size={64} />);
    expect(StyleSheet.flatten(screen.getByTestId('avatar', { includeHiddenElements: true }).props.style)).toMatchObject({ width: 64, height: 64, borderRadius: 32 });
  });

  it('draws the action colour in light and dark', async () => {
    expect(
      await inBothSchemes(
        () => render(<Avatar label="Asha Rao" />),
        () => ({
          letters: colourOf(screen.getByText('AR', { includeHiddenElements: true })),
          circle: StyleSheet.flatten(screen.getByTestId('avatar', { includeHiddenElements: true }).props.style).backgroundColor,
        }),
      ),
    ).toEqual({
      light: { letters: palettes.light.onAction, circle: palettes.light.action },
      dark: { letters: palettes.dark.onAction, circle: palettes.dark.action },
    });
  });
});
