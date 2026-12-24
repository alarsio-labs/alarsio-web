// The photos on one bill or payment request card. Owner: Offline Sync (Nikhil). ADR-088.

import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { MONEY_PHOTO_MAX, moneyPhotoStatusText, type MoneyPhoto } from '../party/money-photo';
import { Button } from '../ui/Button';
import { StatusBadge } from '../ui/StatusBadge';
import { Text } from '../ui/Text';
import { useTheme } from '../ui/useTheme';

export interface MoneyPhotosProps {
  list: MoneyPhoto[];
  canAdd: boolean;
  /** The camera and gallery choice is open on this card. */
  adding: boolean;
  /** Why the last try on this card added nothing. */
  message: string | null;
  onOpen: () => void;
  onClose: () => void;
  onPick: (source: 'camera' | 'library') => void;
}

export function MoneyPhotos({ list, canAdd, adding, message, onOpen, onClose, onPick }: MoneyPhotosProps) {
  const { t } = useTranslation();
  const { tone } = useTheme();
  const room = canAdd && list.length < MONEY_PHOTO_MAX;
  return (
    <>
      {list.map((photo, i) => {
        const shown = moneyPhotoStatusText(photo);
        return (
          <View key={photo.recordId} accessibilityLiveRegion="polite">
            <StatusBadge tone={shown.tone} label={t('dailyReport.photoLine', { n: i + 1, status: shown.text })} />
          </View>
        );
      })}
      {room && !adding && <Button kind="secondary" label={t('siteParties.photo.add')} onPress={onOpen} />}
      {room && adding && (
        <>
          {message && (
            <Text color={tone.attention.text} accessibilityLiveRegion="polite">
              {message}
            </Text>
          )}
          <Button kind="secondary" label={t('dailyReport.takePhoto')} onPress={() => onPick('camera')} />
          <Button kind="secondary" label={t('dailyReport.choosePhoto')} onPress={() => onPick('library')} />
          <Button kind="secondary" label={t('siteParties.cancel')} onPress={onClose} />
        </>
      )}
    </>
  );
}
