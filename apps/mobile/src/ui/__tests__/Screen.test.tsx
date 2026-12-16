import { render, screen, within } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Screen } from '../Screen';
import { Text } from '../Text';

const METRICS = { frame: { x: 0, y: 0, width: 360, height: 640 }, insets: { top: 24, left: 0, right: 0, bottom: 0 } };
const Insets = ({ children }: { children: ReactNode }) => <SafeAreaProvider initialMetrics={METRICS}>{children}</SafeAreaProvider>;

describe('Screen footer', () => {
  it('shows the footer outside the scrolling content, so it stays in view', async () => {
    await render(
      <Screen footer={<Text>Pinned</Text>}>
        <Text>Body</Text>
      </Screen>,
      { wrapper: Insets },
    );
    const scroll = within(screen.getByTestId('screen-scroll'));
    expect(scroll.getByText('Body')).toBeTruthy();
    expect(scroll.queryByText('Pinned')).toBeNull();
    expect(within(screen.getByTestId('screen-footer')).getByText('Pinned')).toBeTruthy();
  });

  it('has no footer bar when none is given', async () => {
    await render(
      <Screen>
        <Text>Body</Text>
      </Screen>,
      { wrapper: Insets },
    );
    expect(screen.queryByTestId('screen-footer')).toBeNull();
  });
});
