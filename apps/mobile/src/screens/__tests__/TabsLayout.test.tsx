import { render } from '@testing-library/react-native';
import { Tabs } from 'expo-router';

import { CaptureAccessContext } from '../../auth/capture-access-context';
import type { CaptureAccess } from '../../auth/role';
import TabsLayout from '../../app/(tabs)/_layout';

// Jest does not load expo-router: the tab bar is a stand-in that records what it was given.
jest.mock('expo-router', () => {
  const Tabs = jest.fn(({ children }: { children: unknown }) => children);
  (Tabs as unknown as { Screen: jest.Mock }).Screen = jest.fn(() => null);
  return { Tabs };
});

type ScreenProps = { name: string; options: { title: string; href?: null } };

const draw = async (access?: CaptureAccess) => {
  jest.mocked(Tabs).mockClear();
  jest.mocked(Tabs.Screen).mockClear();
  await render(
    access ? (
      <CaptureAccessContext.Provider value={access}>
        <TabsLayout />
      </CaptureAccessContext.Provider>
    ) : (
      <TabsLayout />
    ),
  );
  const screens = jest.mocked(Tabs.Screen).mock.calls.map((c) => c[0] as unknown as ScreenProps);
  return {
    shown: screens.filter((s) => s.options.href !== null).map((s) => s.options.title),
    tabs: jest.mocked(Tabs).mock.calls[0]![0] as { backBehavior?: string },
  };
};

describe('tab bar by role', () => {
  it('gives a supervisor or project manager Today, Sites, Reports and More', async () => {
    expect((await draw('capture')).shown).toEqual(['Today', 'Sites', 'Reports', 'More']);
  });

  it.each(['web', 'none'] as const)('gives the %s shell only Home and More', async (access) => {
    expect((await draw(access)).shown).toEqual(['Home', 'More']);
  });

  it('keeps the full bar outside the access gate', async () => {
    expect((await draw()).shown).toHaveLength(4);
  });

  it('sends back from a tab to the first tab, which is Home', async () => {
    expect((await draw('capture')).tabs.backBehavior).toBe('firstRoute');
  });
});
