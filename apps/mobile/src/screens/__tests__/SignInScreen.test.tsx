import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';

import type { SignInResult } from '../../auth/auth-client';
import { palettes } from '../../theme';
import { colourOf, inBothSchemes } from '../../ui/test-support/scheme';
import { SignInScreen } from '../SignInScreen';

describe('SignInScreen', () => {
  it('passes the typed email and password to signIn', async () => {
    const signIn = jest.fn((): Promise<SignInResult> => Promise.resolve({ ok: true, user: { id: 'u', email: 'a@x.in' } }));
    await render(<SignInScreen signIn={signIn} />);

    await fireEvent.changeText(screen.getByLabelText('Email'), 'a@x.in');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'secret123');
    await fireEvent.press(screen.getByRole('button', { name: /^Sign/ }));

    expect(signIn).toHaveBeenCalledWith('a@x.in', 'secret123');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows the failure message and lets the user try again', async () => {
    const signIn = jest.fn((): Promise<SignInResult> => Promise.resolve({ ok: false, message: 'Email or password is wrong.' }));
    await render(<SignInScreen signIn={signIn} />);

    await fireEvent.changeText(screen.getByLabelText('Email'), 'a@x.in');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'bad');
    await fireEvent.press(screen.getByRole('button', { name: /^Sign/ }));

    expect(await screen.findByText('Email or password is wrong.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: /^Sign/ }));
    expect(signIn).toHaveBeenCalledTimes(2);
  });

  it('says nothing about a session ending on a normal visit', async () => {
    await render(<SignInScreen signIn={jest.fn()} />);
    expect(screen.queryByText('You were signed out.')).toBeNull();
  });

  it('says the session ended and that unsent records are kept', async () => {
    await render(<SignInScreen signIn={jest.fn()} sessionEnded />);
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByText('You were signed out.')).toBeTruthy();
    expect(screen.getByText(/Records not sent yet are still on this phone/)).toBeTruthy();
  });

  it('points new people to their invite link', async () => {
    await render(<SignInScreen signIn={jest.fn()} />);
    expect(screen.getByText(/invite link/)).toBeTruthy();
  });

  it('sends once even when tapped twice quickly', async () => {
    let resolve: (r: SignInResult) => void = () => undefined;
    const signIn = jest.fn(() => new Promise<SignInResult>((r) => { resolve = r; }));
    await render(<SignInScreen signIn={signIn} />);
    await fireEvent.changeText(screen.getByLabelText('Email'), 'a@x.in');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'pw');
    const button = screen.getByRole('button', { name: /^Sign/ });
    await fireEvent.press(button);
    await fireEvent.press(button);
    expect(signIn).toHaveBeenCalledTimes(1);
    resolve({ ok: false, message: 'Email or password is wrong.' });
    expect(await screen.findByText('Email or password is wrong.')).toBeTruthy();
  });

  it('shows the language switch only when asked, and reports the choice', async () => {
    await render(<SignInScreen signIn={jest.fn()} />);
    expect(screen.queryByRole('button', { name: 'हिन्दी' })).toBeNull();
    await screen.unmount();

    const onChangeLanguage = jest.fn();
    await render(<SignInScreen signIn={jest.fn()} onChangeLanguage={onChangeLanguage} />);
    await fireEvent.press(screen.getByRole('button', { name: 'हिन्दी' }));
    expect(onChangeLanguage).toHaveBeenCalledWith('hi');
    await fireEvent.press(screen.getByRole('button', { name: 'English' }));
    expect(onChangeLanguage).toHaveBeenCalledWith('en');
  });

  it('opens the password reset page on alarsio.com', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await render(<SignInScreen signIn={jest.fn()} />);

    await fireEvent.press(screen.getByLabelText('Forgot password? Opens the reset page on alarsio.com'));

    expect(open).toHaveBeenCalledWith('https://alarsio.com/forgot-password');
    open.mockRestore();
  });

  it('shows Continue with Google only when it can run, and says so when it fails', async () => {
    await render(<SignInScreen signIn={jest.fn()} />);
    expect(screen.queryByRole('button', { name: 'Continue with Google' })).toBeNull();
    await screen.unmount();

    const signInWithGoogle = jest.fn(async () => 'failed' as const);
    await render(<SignInScreen signIn={jest.fn()} signInWithGoogle={signInWithGoogle} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Continue with Google' }));
    expect(signInWithGoogle).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/Could not sign in with Google/)).toBeTruthy();
  });

  it('stays quiet when Google sign-in is cancelled', async () => {
    const signInWithGoogle = jest.fn(async () => 'cancelled' as const);
    await render(<SignInScreen signIn={jest.fn()} signInWithGoogle={signInWithGoogle} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Continue with Google' }));
    expect(signInWithGoogle).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps the title readable on the ground of the light or dark setting of the phone', async () => {
    const signIn = jest.fn((): Promise<SignInResult> => Promise.resolve({ ok: false, message: 'x' }));
    expect(
      await inBothSchemes(
        () => render(<SignInScreen signIn={signIn} />),
        () => colourOf(screen.getByRole('header')),
      ),
    ).toEqual({ light: '#171717', dark: palettes.dark.text });
  });
});
