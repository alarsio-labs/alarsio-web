// Settings: screen colours, language, the legal and contact links, the app version, and sign out.
// Owner: Identity (Manish).

import { useTranslation } from 'react-i18next';
import { Linking, StyleSheet, View } from 'react-native';

import { CONTACT_URL, PRIVACY_URL, TERMS_URL } from '../config/support';
import type { Language } from '../i18n';
import { space } from '../theme';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Screen } from '../ui/Screen';
import { useAppearance, type Appearance } from '../ui/appearance';
import { Text } from '../ui/Text';
import { useTheme } from '../ui/useTheme';
import { ScreenTitle } from './ScreenTitle';
import { useSignOutFlow, type SignOutFlowProps } from './use-sign-out-flow';

export interface SettingsScreenProps extends SignOutFlowProps {
  appVersion: string;
  /** The Android build number. Left out when the app cannot tell, so no line is shown. */
  buildNumber?: string;
  onChangeLanguage: (language: Language) => void;
  onChangeAppearance: (appearance: Appearance) => void;
}

const LANGUAGES: Language[] = ['en', 'hi'];
const APPEARANCES: Appearance[] = ['system', 'light', 'dark'];
const LINKS = [
  { key: 'about.privacy', url: PRIVACY_URL },
  { key: 'settings.terms', url: TERMS_URL },
  { key: 'settings.contact', url: CONTACT_URL },
] as const;

export function SettingsScreen({ appVersion, buildNumber, user, unsentCounts, signOut, onChangeLanguage, onChangeAppearance }: SettingsScreenProps) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const appearance = useAppearance();
  const signOutFlow = useSignOutFlow({ user, unsentCounts, signOut });

  return (
    <Screen>
      <ScreenTitle screen="settings" />
      <Card>
        <Text bold accessibilityRole="header">
          {t('appearance.title')}
        </Text>
        {APPEARANCES.map((choice) => (
          <Button
            key={choice}
            kind={appearance === choice ? 'primary' : 'secondary'}
            icon={appearance === choice ? 'ok' : undefined}
            label={t(`appearance.${choice}`)}
            onPress={() => onChangeAppearance(choice)}
          />
        ))}
      </Card>

      <Card>
        <Text bold accessibilityRole="header">
          {t('language.title')}
        </Text>
        <View style={styles.languages}>
          {LANGUAGES.map((code) => (
            <Button
              key={code}
              kind={i18n.language === code ? 'primary' : 'secondary'}
              icon={i18n.language === code ? 'ok' : undefined}
              label={t(`language.${code}`)}
              onPress={() => onChangeLanguage(code)}
              style={styles.language}
            />
          ))}
        </View>
      </Card>

      <Card>
        <Text bold accessibilityRole="header">
          {t('settings.legal')}
        </Text>
        {LINKS.map(({ key, url }) => (
          <Button
            key={key}
            kind="ghost"
            accessibilityRole="link"
            label={t(key)}
            onPress={() => void Linking.openURL(url).catch(() => undefined)}
          />
        ))}
      </Card>

      <Card>
        <Text bold accessibilityRole="header">
          {t('settings.about')}
        </Text>
        <Text color={colors.muted}>{t('about.version', { version: appVersion })}</Text>
        {buildNumber ? <Text color={colors.muted}>{t('settings.build', { build: buildNumber })}</Text> : null}
      </Card>

      <Button kind="secondary" label={t('common.signOut')} onPress={() => void signOutFlow.start()} />
      {signOutFlow.dialog}
    </Screen>
  );
}

const styles = StyleSheet.create({
  languages: { flexDirection: 'row', gap: space.sm },
  language: { flex: 1 },
});
