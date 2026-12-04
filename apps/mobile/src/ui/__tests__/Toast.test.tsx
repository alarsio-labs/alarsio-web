import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { palettes } from '../../theme';
import { inBothSchemes } from '../test-support/scheme';
import { contrast } from '../test-support/contrast';
import { Button } from '../Button';
import { ToastProvider, useToast } from '../Toast';

const METRICS = { frame: { x: 0, y: 0, width: 360, height: 640 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const Wrapper = ({ children }: { children: ReactNode }) => (
  <SafeAreaProvider initialMetrics={METRICS}>
    <ToastProvider>{children}</ToastProvider>
  </SafeAreaProvider>
);

const Trigger = ({ message, action }: { message: string; action?: { label: string; onPress: () => void } }) => {
  const show = useToast();
  return <Button label="Go" onPress={() => show(message, { action })} />;
};

describe('Toast', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('shows the message, announces it, and goes after 4 seconds', async () => {
    await render(<Trigger message="Saved on this phone" />, { wrapper: Wrapper });
    await fireEvent.press(screen.getByRole('button', { name: 'Go' }));
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByText('Saved on this phone')).toBeTruthy();
    await act(() => jest.advanceTimersByTime(4001));
    expect(screen.queryByText('Saved on this phone')).toBeNull();
  });

  it('replaces the old message with a new one', async () => {
    await render(
      <>
        <Trigger message="First" />
        <Trigger message="Second" />
      </>,
      { wrapper: Wrapper },
    );
    const [first, second] = screen.getAllByRole('button', { name: 'Go' });
    await fireEvent.press(first);
    await fireEvent.press(second);
    expect(screen.queryByText('First')).toBeNull();
    expect(screen.getByText('Second')).toBeTruthy();
  });

  it('runs its action once and closes', async () => {
    const onPress = jest.fn();
    await render(<Trigger message="Entry removed" action={{ label: 'Undo', onPress }} />, { wrapper: Wrapper });
    await fireEvent.press(screen.getByRole('button', { name: 'Go' }));
    await act(() => jest.advanceTimersByTime(5000));
    expect(screen.getByText('Entry removed')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Undo' }));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Entry removed')).toBeNull();
  });

  it('draws on the strong colour of each appearance, with AA text', async () => {
    const backgrounds = await inBothSchemes(
      async () => {
        await render(<Trigger message="Hi" />, { wrapper: Wrapper });
        await fireEvent.press(screen.getByRole('button', { name: 'Go' }));
      },
      () => StyleSheet.flatten(screen.getByRole('alert').props.style).backgroundColor,
    );
    expect(backgrounds).toEqual({ light: palettes.light.strong, dark: palettes.dark.strong });
    for (const scheme of ['light', 'dark'] as const) {
      expect(contrast(palettes[scheme].onStrong, palettes[scheme].strong)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
