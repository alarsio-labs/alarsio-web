// The Home tab for owners and accountants (and for accounts with no company yet):
// the phone is the site capture app; their work is on the web. Owner: Identity.

import { useTranslation } from 'react-i18next';
import { Linking } from 'react-native';

import { WEB_URL } from '../config/support';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Screen } from '../ui/Screen';
import { Text } from '../ui/Text';

export interface WebHomeScreenProps {
  kind: 'web' | 'none';
}

export function WebHomeScreen({ kind }: WebHomeScreenProps) {
  const { t } = useTranslation();
  return (
    <Screen>
      <Card>
        <Text>{kind === 'web' ? t('useWeb.onWeb') : t('useWeb.noCompany')}</Text>
        {kind === 'web' && (
          <Button
            accessibilityRole="link"
            label={t('useWeb.open')}
            onPress={() => void Linking.openURL(WEB_URL).catch(() => undefined)}
          />
        )}
      </Card>
    </Screen>
  );
}
