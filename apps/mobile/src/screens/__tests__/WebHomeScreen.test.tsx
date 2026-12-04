import { fireEvent, render, screen } from '@testing-library/react-native';
import { Text as RNText, Linking, StyleSheet, type ViewStyle } from 'react-native';

import { palettes } from '../../theme';
import { useAccess } from '../../auth/capture-access-context';
import { inBothSchemes } from '../../ui/test-support/scheme';
import { AccessGate } from '../AccessGate';
import { WebHomeScreen } from '../WebHomeScreen';

const USER = { id: '11111111-0000-4000-8000-00000000000a', email: 'o@example.com' };
const memory = () => ({
  getItem: async () => null,
  setItem: async () => undefined,
  getAllKeys: async () => [] as string[],
  multiRemove: async () => undefined,
});

describe('WebHomeScreen', () => {
  afterEach(() => jest.restoreAllMocks());

  it('points owners and accountants to alarsio.com and opens it', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await render(<WebHomeScreen kind="web" />);

    expect(screen.getByText('Reviews, wages and the overview are on the web at alarsio.com.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('link', { name: 'Open alarsio.com' }));
    expect(open).toHaveBeenCalledWith('https://alarsio.com');
  });

  it('tells an account with no company to ask for an invite link', async () => {
    await render(<WebHomeScreen kind="none" />);

    expect(screen.getByText('Your account is not part of a company yet. Ask your manager for an invite link.')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Open alarsio.com' })).toBeNull();
  });
});

describe('AccessGate', () => {
  // Shows what the children read from the gate.
  const Probe = () => <RNText>{`access: ${useAccess()}`}</RNText>;
  const gate = (access: 'capture' | 'web' | 'none') =>
    render(
      <AccessGate user={USER} fetchAccess={async () => access} store={memory()}>
        <Probe />
      </AccessGate>,
    );

  it.each(['capture', 'web', 'none'] as const)('hands the children the %s answer', async (access) => {
    await gate(access);
    expect(await screen.findByText(`access: ${access}`)).toBeTruthy();
  });

  it('shows a spinner and not the children while the answer is unknown', async () => {
    await render(
      <AccessGate user={USER} fetchAccess={() => new Promise(() => undefined)} store={memory()}>
        <Probe />
      </AccessGate>,
    );
    expect(screen.getByLabelText('Loading')).toBeTruthy();
    expect(screen.queryByText(/access:/)).toBeNull();
  });

  it('paints the loading ground for the light or dark setting of the phone', async () => {
    expect(
      await inBothSchemes(
        () =>
          render(
            <AccessGate user={USER} fetchAccess={() => new Promise(() => undefined)} store={memory()}>
              {null}
            </AccessGate>,
          ),
        () => (StyleSheet.flatten(screen.root?.props.style) as ViewStyle).backgroundColor,
      ),
    ).toEqual({ light: palettes.light.ground, dark: palettes.dark.ground });
  });
});
