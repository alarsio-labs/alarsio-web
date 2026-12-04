import { act, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { tones } from '../../theme';
import { OfflineBanner, type NetState } from '../OfflineBanner';
import { contrast } from '../test-support/contrast';
import { inBothSchemes } from '../test-support/scheme';

function fakeNet() {
  let listener: (s: NetState) => void = () => undefined;
  return {
    source: {
      addEventListener: (l: (s: NetState) => void) => {
        listener = l;
        return () => undefined;
      },
    },
    emit: (s: NetState) => act(() => listener(s)),
  };
}

const OFFLINE = { isConnected: false, isInternetReachable: false };
const ONLINE = { isConnected: true, isInternetReachable: true };
const MESSAGE = 'No internet. Your work is saved on this phone.';

describe('OfflineBanner', () => {
  it('shows only while the phone is offline, and hides when it is back', async () => {
    const net = fakeNet();
    await render(<OfflineBanner message={MESSAGE} netInfo={net.source} />);
    expect(screen.queryByText(MESSAGE)).toBeNull();
    await net.emit(OFFLINE);
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByText(MESSAGE)).toBeTruthy();
    await net.emit(ONLINE);
    expect(screen.queryByText(MESSAGE)).toBeNull();
  });

  it('counts a connection with no internet as offline', async () => {
    const net = fakeNet();
    await render(<OfflineBanner message={MESSAGE} netInfo={net.source} />);
    await net.emit({ isConnected: true, isInternetReachable: false });
    expect(screen.getByText(MESSAGE)).toBeTruthy();
  });

  it('uses the amber tint of each appearance', async () => {
    const net = fakeNet();
    const tints = await inBothSchemes(
      async () => {
        await render(<OfflineBanner message={MESSAGE} netInfo={net.source} />);
        await net.emit(OFFLINE);
      },
      () => StyleSheet.flatten(screen.getByRole('alert').props.style).backgroundColor,
    );
    expect(tints).toEqual({ light: tones.light.wait.tint, dark: tones.dark.wait.tint });
  });

  it.each(['light', 'dark'] as const)('has AA contrast for its text in %s', (scheme) => {
    expect(contrast(tones[scheme].wait.text, tones[scheme].wait.tint)).toBeGreaterThanOrEqual(4.5);
  });
});
