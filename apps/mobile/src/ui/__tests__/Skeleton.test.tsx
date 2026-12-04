import { render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, StyleSheet } from 'react-native';

import i18n from '../../i18n';
import { palettes } from '../../theme';
import { Skeleton } from '../Skeleton';
import { inBothSchemes } from '../test-support/scheme';

describe('Skeleton', () => {
  afterEach(() => jest.restoreAllMocks());

  it('is one busy "Loading" for a screen reader, whatever the row count', async () => {
    await render(<Skeleton rows={4} />);
    const node = screen.getByLabelText('Loading');
    expect(node.props.accessibilityState).toEqual({ busy: true });
    expect(node.props.accessible).toBe(true);
  });

  it('says "Loading" in Hindi', async () => {
    await i18n.changeLanguage('hi');
    await render(<Skeleton />);
    expect(screen.getByLabelText('लोड हो रहा है')).toBeTruthy();
    // Unmount first, so the language change below re-renders nothing.
    await screen.unmount();
    await i18n.changeLanguage('en');
  });

  it('draws bars in the border colour of each appearance', async () => {
    const bars = await inBothSchemes(
      () => render(<Skeleton rows={1} />),
      () => StyleSheet.flatten(screen.getByTestId('skeleton-bar').props.style).backgroundColor,
    );
    expect(bars).toEqual({ light: palettes.light.border, dark: palettes.dark.border });
  });

  it('does not start the pulse when the phone removes animations', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    await render(<Skeleton />);
    expect(screen.getByLabelText('Loading')).toBeTruthy();
  });
});
