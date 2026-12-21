// The four tabs: Today, Sites, Reports, More. Detail screens (check-in, register,
// report, materials) are Stack screens in the root layout, above these tabs.

import { Tabs } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { useAccess } from '../../auth/capture-access-context';
import { AppHeader } from '../../screens/AppHeader';
import { Icon, type IconName } from '../../ui/Icon';
import { useFontStyle } from '../../ui/Text';
import { useTheme } from '../../ui/useTheme';

const TABS: { name: string; key: 'today' | 'sites' | 'reports' | 'more'; icon: IconName; captureOnly: boolean }[] = [
  { name: 'index', key: 'today', icon: 'today', captureOnly: false },
  { name: 'sites', key: 'sites', icon: 'sites', captureOnly: true },
  { name: 'reports', key: 'reports', icon: 'report', captureOnly: true },
  { name: 'more', key: 'more', icon: 'more', captureOnly: false },
];

export default function TabsLayout() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const labelFont = useFontStyle(true);
  // Only supervisors capture on the phone. Everyone else gets Home and More only (ADR-050).
  const captures = useAccess() === 'capture';
  return (
    <Tabs
      // Back from any tab goes to Home. Back from Home leaves the app.
      backBehavior="firstRoute"
      screenOptions={{
        header: ({ options, route }) => (
          <AppHeader title={options.title ?? ''} showSync={captures && route.name !== 'index'} />
        ),
        // The darker orange: the bright one is too pale as text on white (docs/DESIGN.md section 5).
        tabBarActiveTintColor: colors.actionText,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { backgroundColor: colors.card, borderTopColor: colors.border },
        tabBarLabelStyle: { fontSize: 12, ...labelFont },
        tabBarItemStyle: { minHeight: 48 },
        sceneStyle: { backgroundColor: colors.ground },
      }}
    >
      {TABS.map(({ name, key, icon, captureOnly }) => (
        <Tabs.Screen
          key={name}
          name={name}
          options={{
            title: t(`tabs.${!captures && key === 'today' ? 'home' : key}`),
            // href null hides the tab from the bar.
            ...(captureOnly && !captures && { href: null }),
            // The selected tab sits in a soft orange pill (the Material 3 indicator), so the choice is not colour alone.
            tabBarIcon: ({ color, focused }) => (
              <View style={[styles.pill, focused && { backgroundColor: colors.actionText + '29' }]}>
                <Icon name={icon} size={24} color={color} />
              </View>
            ),
          }}
        />
      ))}
    </Tabs>
  );
}

const styles = StyleSheet.create({
  pill: { width: 56, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});
