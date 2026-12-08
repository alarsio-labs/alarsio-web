import { fireEvent, render, screen } from '@testing-library/react-native';
import { Text as RNText, Linking, StyleSheet, type TextStyle, type ViewStyle } from 'react-native';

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

describe('WebHomeScreen owner Today', () => {
  const rows = [
    { siteId: 's1', siteName: 'Alpha', report: 'not_filed' as const, flagged: false, attention: 0 },
    { siteId: 's2', siteName: 'Beta', report: 'waiting' as const, flagged: true, attention: 2 },
  ];

  it('lists each site with its report state, the flag and the attendance items', async () => {
    await render(<WebHomeScreen kind="web" today={{ state: 'ready', rows }} />);

    expect(screen.getByRole('header', { name: 'Today across sites' })).toBeTruthy();
    expect(screen.getByText('Alpha')).toBeTruthy();
    expect(screen.getByText('Report not filed')).toBeTruthy();
    expect(screen.getByText('Report waiting for review')).toBeTruthy();
    expect(screen.getByText('Flagged')).toBeTruthy();
    expect(screen.getByText('2 attendance items to look at')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open alarsio.com' })).toBeTruthy();
  });

  it('says it needs a signal when offline and retries on request', async () => {
    const retry = jest.fn();
    await render(<WebHomeScreen kind="web" today={{ state: 'offline' }} onRetry={retry} />);

    expect(screen.getByText('Needs a signal to show today across your sites.')).toBeTruthy();
    expect(screen.queryByText('Alpha')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('shows an error, never an empty board, when the read fails', async () => {
    await render(<WebHomeScreen kind="web" today={{ state: 'error' }} />);

    expect(screen.getByText("Could not read today's sites.")).toBeTruthy();
    expect(screen.queryByText('No active sites yet.')).toBeNull();
  });

  it('says so when an owner has no active site', async () => {
    await render(<WebHomeScreen kind="web" today={{ state: 'ready', rows: [] }} />);
    expect(screen.getByText('No active sites yet.')).toBeTruthy();
  });

  it('shows no Today block for an accountant or an account with no company', async () => {
    await render(<WebHomeScreen kind="web" today={null} />);
    expect(screen.queryByText('Today across sites')).toBeNull();
    expect(screen.getByText('Reviews, wages and the overview are on the web at alarsio.com.')).toBeTruthy();
  });

  it('draws in light and dark', async () => {
    const seen = await inBothSchemes(
      () => render(<WebHomeScreen kind="web" today={{ state: 'ready', rows }} />),
      () => (StyleSheet.flatten(screen.getByText('Alpha').props.style) as TextStyle).color,
    );
    expect(seen).toEqual({ light: palettes.light.text, dark: palettes.dark.text });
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
