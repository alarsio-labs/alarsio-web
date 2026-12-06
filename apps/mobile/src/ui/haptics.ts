// A short tap on the hand when a mark or save is kept. A phone that cannot vibrate ignores it.

import * as Haptics from 'expo-haptics';

export const tapSaved = () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
