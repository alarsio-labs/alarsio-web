import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { StyleSheet, type ViewStyle } from 'react-native';
import * as RN from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import i18n from '../../i18n';
import { Button } from '../Button';
import { Card } from '../Card';
import { EmptyState } from '../EmptyState';
import { ListRow } from '../ListRow';
import { ScreenHeader } from '../ScreenHeader';
import { StatusBadge } from '../StatusBadge';
import { Text } from '../Text';
import { TextField } from '../TextField';
import { inBothSchemes } from '../test-support/scheme';
import { useTheme } from '../useTheme';
import { palettes } from '../../theme';

const METRICS = { frame: { x: 0, y: 0, width: 360, height: 640 }, insets: { top: 24, left: 0, right: 0, bottom: 0 } };
const Insets = ({ children }: { children: ReactNode }) => (
  <SafeAreaProvider initialMetrics={METRICS}>{children}</SafeAreaProvider>
);

const minHeightOf = (style: unknown): number => (StyleSheet.flatten(style as ViewStyle) as ViewStyle).minHeight as number;

describe('Button', () => {
  it('presses, and is at least 48 dp tall', async () => {
    const onPress = jest.fn();
    await render(<Button label="Save" onPress={onPress} />);
    const button = screen.getByRole('button', { name: 'Save' });
    expect(minHeightOf(button.props.style)).toBeGreaterThanOrEqual(48);
    await fireEvent.press(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('ignores taps while busy or disabled', async () => {
    const onPress = jest.fn();
    await render(
      <>
        <Button label="Busy" busy onPress={onPress} />
        <Button label="Off" disabled onPress={onPress} />
      </>,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Busy' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Off' }));
    expect(onPress).not.toHaveBeenCalled();
  });

  it('keeps its label while busy', async () => {
    await render(<Button label="Saving" busy onPress={jest.fn()} />);
    expect(screen.getByText('Saving')).toBeTruthy();
  });
});

describe('ListRow', () => {
  it('is a button with a chevron when it opens something', async () => {
    const onPress = jest.fn();
    await render(<ListRow title="Tower A" hint="Pune" onPress={onPress} />);
    const row = screen.getByRole('button', { name: 'Tower A, Pune' });
    expect(minHeightOf(row.props.style)).toBeGreaterThanOrEqual(56);
    await fireEvent.press(row);
    expect(onPress).toHaveBeenCalled();
  });

  it('is plain text with no onPress', async () => {
    await render(<ListRow title="Tower A" />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText('Tower A')).toBeTruthy();
  });
});

describe('TextField', () => {
  it('has a label, passes typing through, and shows the error', async () => {
    const onChangeText = jest.fn();
    await render(<TextField label="Phone" value="" onChangeText={onChangeText} error="Too short" />);
    await fireEvent.changeText(screen.getByLabelText('Phone'), '98');
    expect(onChangeText).toHaveBeenCalledWith('98');
    expect(screen.getByText('Too short')).toBeTruthy();
    expect(minHeightOf(screen.getByLabelText('Phone').props.style)).toBeGreaterThanOrEqual(48);
  });

  it('draws a thicker border while focused, and calls the focus handlers it was given', async () => {
    const onFocus = jest.fn();
    await render(<TextField label="Phone" value="" onChangeText={jest.fn()} onFocus={onFocus} />);
    const border = () => (StyleSheet.flatten(screen.getByLabelText('Phone').props.style) as { borderWidth: number }).borderWidth;
    expect(border()).toBe(1);
    await fireEvent(screen.getByLabelText('Phone'), 'focus');
    expect(border()).toBe(2);
    expect(onFocus).toHaveBeenCalled();
    await fireEvent(screen.getByLabelText('Phone'), 'blur');
    expect(border()).toBe(1);
  });
});

describe('TextField when it cannot be edited', () => {
  it('is flat, with a quiet border and muted text, in both appearances', async () => {
    const looks = await inBothSchemes(
      () => render(<TextField label="Site" value="Tower A" editable={false} />),
      () => {
        const field = screen.getByLabelText('Site');
        const { backgroundColor, borderColor, color } = StyleSheet.flatten(field.props.style) as ViewStyle & { color: string };
        return { backgroundColor, borderColor, color, disabled: field.props.accessibilityState.disabled };
      },
    );
    for (const scheme of ['light', 'dark'] as const) {
      const c = palettes[scheme];
      expect(looks[scheme]).toEqual({ backgroundColor: c.ground, borderColor: c.border, color: c.muted, disabled: true });
    }
  });
});

describe('useTheme', () => {
  const Probe = () => <Text>{useTheme().colors.ground}</Text>;
  afterEach(() => jest.restoreAllMocks());

  it('gives the light palette by default', async () => {
    await render(<Probe />);
    expect(screen.getByText(palettes.light.ground)).toBeTruthy();
  });

  it('gives the dark palette when the phone is dark', async () => {
    jest.spyOn(RN, 'useColorScheme').mockReturnValue('dark');
    await render(<Probe />);
    expect(screen.getByText(palettes.dark.ground)).toBeTruthy();
  });
});

describe('StatusBadge, EmptyState, Card, ScreenHeader', () => {
  it('StatusBadge shows its word', async () => {
    await render(<StatusBadge tone="ok" label="Present" />);
    expect(screen.getByLabelText('Present')).toBeTruthy();
  });

  it('EmptyState shows the sentence and runs its one action', async () => {
    const onPress = jest.fn();
    await render(<EmptyState title="No sites yet" action={{ label: 'Refresh', onPress }} />);
    expect(screen.getByText('No sites yet')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Refresh' }));
    expect(onPress).toHaveBeenCalled();
  });

  it('Card renders its children', async () => {
    await render(
      <Card>
        <Text>Inside</Text>
      </Card>,
    );
    expect(screen.getByText('Inside')).toBeTruthy();
  });

  it('ScreenHeader shows the title as a header, and Back only when given', async () => {
    const onBack = jest.fn();
    await render(<ScreenHeader title="Reports" onBack={onBack} />, { wrapper: Insets });
    expect(screen.getByRole('header', { name: 'Reports' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(onBack).toHaveBeenCalled();
  });

  it('ScreenHeader has no Back on a top-level screen', async () => {
    await render(<ScreenHeader title="Today" />, { wrapper: Insets });
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
  });
});

describe('Text', () => {
  afterEach(() => i18n.changeLanguage('en'));

  it('keeps font scaling on, capped', async () => {
    await render(<Text>Hello</Text>);
    expect(screen.getByText('Hello').props.maxFontSizeMultiplier).toBe(1.4);
  });

  it('uses the bundled Devanagari font in Hindi', async () => {
    await i18n.changeLanguage('hi');
    await render(<Text bold>नमस्ते</Text>);
    expect(StyleSheet.flatten(screen.getByText('नमस्ते').props.style).fontFamily).toBe('NotoSansDevanagari_700Bold');
  });
});
