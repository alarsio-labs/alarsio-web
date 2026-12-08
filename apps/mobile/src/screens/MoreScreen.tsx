// The More tab: a way to Profile and Settings, and Help (how to reach us, the tutorial).
// Owner: Identity (Manish).

import { useTranslation } from 'react-i18next';
import { Linking, StyleSheet, View } from 'react-native';

import { SUPPORT_EMAIL, SUPPORT_WHATSAPP_DISPLAY, SUPPORT_WHATSAPP_URL } from '../config/support';
import { space } from '../theme';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { ListRow } from '../ui/ListRow';
import { Screen } from '../ui/Screen';
import { Text } from '../ui/Text';

export interface MoreScreenProps {
  onOpenProfile: () => void;
  onOpenSettings: () => void;
  /** Opens the tutorial again ("How Alarsio works"). Without it, the link is not shown. */
  onOpenTutorial?: () => void;
  /** Opens a prepared mail to support (ADR-076). Without it, the button is not shown. */
  onReportProblem?: () => void;
}

export function MoreScreen({ onOpenProfile, onOpenSettings, onOpenTutorial, onReportProblem }: MoreScreenProps) {
  const { t } = useTranslation();
  const open = (url: string) => void Linking.openURL(url).catch(() => undefined);

  return (
    <Screen>
      <View style={styles.rows}>
        <ListRow title={t('titles.profile')} hint={t('more.profileHint')} onPress={onOpenProfile} />
        <ListRow title={t('titles.settings')} hint={t('more.settingsHint')} onPress={onOpenSettings} />
      </View>

      <Card>
        <Text variant="heading" bold accessibilityRole="header">
          {t('about.title')}
        </Text>
        <Text>{t('about.needHelp', { email: SUPPORT_EMAIL, whatsapp: SUPPORT_WHATSAPP_DISPLAY })}</Text>
        <Button kind="secondary" label={t('startup.emailSupport')} onPress={() => open(`mailto:${SUPPORT_EMAIL}`)} />
        <Button kind="secondary" label={t('startup.whatsappSupport')} onPress={() => open(SUPPORT_WHATSAPP_URL)} />
        {onReportProblem && <Button kind="secondary" label={t('about.reportProblem')} onPress={onReportProblem} />}
        {onOpenTutorial && <Button kind="ghost" label={t('about.howItWorks')} onPress={onOpenTutorial} />}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  rows: { gap: space.sm },
});
