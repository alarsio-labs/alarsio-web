// The tabs of one site: Home (check-in), Workers (day register), Parties, More, DPR.
// Each tab reuses the screen's own route, which reads siteId from the path.

import { router, Tabs } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { AppHeader } from '../../../screens/AppHeader';
import { Icon, type IconName } from '../../../ui/Icon';
import { useFontStyle } from '../../../ui/Text';
import { useTheme } from '../../../ui/useTheme';

const TABS: { name: string; key: 'home' | 'workers' | 'parties' | 'more' | 'dpr'; icon: IconName }[] = [
  { name: 'index', key: 'home', icon: 'today' },
  { name: 'workers', key: 'workers', icon: 'sites' },
  { name: 'parties', key: 'parties', icon: 'report' },
  { name: 'more', key: 'more', icon: 'more' },
  { name: 'dpr', key: 'dpr', icon: 'report' },
];

export default function SiteTabsLayout() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const labelFont = useFontStyle(true);
  return (
    <Tabs
      backBehavior="firstRoute"
      screenOptions={{
        header: ({ options }) => <AppHeader title={options.title ?? ''} onBack={router.back} />,
        tabBarActiveTintColor: colors.actionText,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { backgroundColor: colors.card, borderTopColor: colors.border },
        tabBarLabelStyle: { fontSize: 12, ...labelFont },
        tabBarItemStyle: { minHeight: 48 },
        sceneStyle: { backgroundColor: colors.ground },
      }}
    >
      {TABS.map(({ name, key, icon }) => (
        <Tabs.Screen
          key={name}
          name={name}
          options={{
            // Each screen sets its own header title, so the tab label is given separately.
            tabBarLabel: t(`siteTabs.${key}`),
            tabBarIcon: ({ color }) => <Icon name={icon} size={24} color={color} />,
          }}
        />
      ))}
    </Tabs>
  );
}
