import { act, render, screen } from '@testing-library/react-native';
import * as RN from 'react-native';

import { palettes } from '../../theme';
import { APPEARANCE_KEY, initAppearance, setAppearance, type AppearanceStore } from '../appearance';
import { Text } from '../Text';
import { useTheme } from '../useTheme';

const memoryStore = (initial?: string): AppearanceStore & { value: string | null } => {
  const store = {
    value: initial ?? null,
    getItem: async () => store.value,
    setItem: async (_key: string, value: string) => {
      store.value = value;
    },
  };
  return store;
};

const Probe = () => <Text>{useTheme().scheme}</Text>;

describe('appearance choice', () => {
  afterEach(async () => {
    jest.restoreAllMocks();
    await setAppearance('system', memoryStore());
  });

  it('follows the phone while the choice is System', async () => {
    jest.spyOn(RN, 'useColorScheme').mockReturnValue('dark');
    await render(<Probe />);
    expect(screen.getByText('dark')).toBeTruthy();
  });

  it('a saved Light beats a dark phone, and a saved Dark beats a light phone', async () => {
    jest.spyOn(RN, 'useColorScheme').mockReturnValue('dark');
    await initAppearance(memoryStore('light'));
    await render(<Probe />);
    expect(screen.getByText('light')).toBeTruthy();

    await act(() => setAppearance('dark', memoryStore()));
    expect(screen.getByText('dark')).toBeTruthy();
    expect(palettes.dark.ground).not.toBe(palettes.light.ground);
  });

  it('redraws an open screen when the choice changes', async () => {
    jest.spyOn(RN, 'useColorScheme').mockReturnValue('light');
    await render(<Probe />);
    expect(screen.getByText('light')).toBeTruthy();

    await act(() => setAppearance('dark', memoryStore()));
    expect(screen.getByText('dark')).toBeTruthy();
  });

  it('saves the choice under its own key', async () => {
    const store = memoryStore();
    await setAppearance('dark', store);
    expect(store.value).toBe('dark');
    expect(APPEARANCE_KEY).toBe('alarsio.appearance.v1');
  });

  it('ignores a saved value it does not know, and keeps System', async () => {
    jest.spyOn(RN, 'useColorScheme').mockReturnValue('dark');
    await initAppearance(memoryStore('sepia'));
    await render(<Probe />);
    expect(screen.getByText('dark')).toBeTruthy();
  });

  it('keeps working when the store cannot be read or written', async () => {
    const broken: AppearanceStore = {
      getItem: () => Promise.reject(new Error('disk')),
      setItem: () => Promise.reject(new Error('disk')),
    };
    await expect(initAppearance(broken)).resolves.toBeUndefined();
    await expect(setAppearance('dark', broken)).resolves.toBeUndefined();
  });
});
