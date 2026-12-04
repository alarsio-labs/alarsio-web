import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import i18n from '../../i18n';
import { palettes } from '../../theme';
import { ConfirmDialog, type ConfirmDialogProps } from '../ConfirmDialog';
import { inBothSchemes } from '../test-support/scheme';

const props = (extra: Partial<ConfirmDialogProps> = {}): ConfirmDialogProps => ({
  visible: true,
  title: 'Sign out?',
  message: '2 records are not sent yet.',
  confirmLabel: 'Sign out',
  cancelLabel: 'Stay signed in',
  onConfirm: jest.fn(),
  onCancel: jest.fn(),
  ...extra,
});

const background = (name: string) => StyleSheet.flatten(screen.getByRole('button', { name }).props.style).backgroundColor;

describe('ConfirmDialog', () => {
  it('shows the question and runs the choice that was tapped', async () => {
    const p = props();
    await render(<ConfirmDialog {...p} />);
    expect(screen.getByRole('header', { name: 'Sign out?' })).toBeTruthy();
    expect(screen.getByText('2 records are not sent yet.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));
    expect(p.onConfirm).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Stay signed in' }));
    expect(p.onCancel).toHaveBeenCalledTimes(1);
  });

  it('shows nothing when not visible', async () => {
    await render(<ConfirmDialog {...props({ visible: false })} />);
    expect(screen.queryByText('Sign out?')).toBeNull();
  });

  it('treats the phone Back button as cancel', async () => {
    const p = props();
    await render(<ConfirmDialog {...p} />);
    await fireEvent(screen.getByTestId('confirm-dialog'), 'requestClose');
    expect(p.onCancel).toHaveBeenCalledTimes(1);
    expect(p.onConfirm).not.toHaveBeenCalled();
  });

  it('makes the action the main button, unless it is destructive', async () => {
    const { rerender } = await render(<ConfirmDialog {...props()} />);
    expect(background('Sign out')).toBe(palettes.light.action);
    await rerender(<ConfirmDialog {...props({ destructive: true })} />);
    expect(background('Stay signed in')).toBe(palettes.light.action);
    expect(background('Sign out')).toBe(palettes.light.card);
  });

  it('draws the panel in the raised colour of each appearance', async () => {
    const panels = await inBothSchemes(
      () => render(<ConfirmDialog {...props()} />),
      () => StyleSheet.flatten(screen.getByRole('header', { name: 'Sign out?' }).parent!.props.style).backgroundColor,
    );
    expect(panels).toEqual({ light: palettes.light.raised, dark: palettes.dark.raised });
  });

  it('reads in Hindi', async () => {
    await i18n.changeLanguage('hi');
    await render(<ConfirmDialog {...props({ title: 'साइन आउट करें?', confirmLabel: 'साइन आउट', cancelLabel: 'साइन इन रहें' })} />);
    expect(screen.getByRole('header', { name: 'साइन आउट करें?' })).toBeTruthy();
    await screen.unmount();
    await i18n.changeLanguage('en');
  });
});
