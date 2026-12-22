// Shown instead of the password screens to a person who signs in with Google and has no password.
// Owner: Identity (Manish).

import { Linking } from 'react-native';
import { useTranslation } from 'react-i18next';

import { WEB_URL } from '../config/support';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Text } from '../ui/Text';

export function UseWebNotice() {
  const { t } = useTranslation();
  return (
    <Card>
      <Text>{t('account.googleOnly')}</Text>
      <Button
        kind="secondary"
        accessibilityRole="link"
        label={t('useWeb.open')}
        onPress={() => void Linking.openURL(WEB_URL).catch(() => undefined)}
      />
    </Card>
  );
}
