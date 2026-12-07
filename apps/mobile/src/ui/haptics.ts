// A short tap on the hand when a mark or save is kept, or refused. A phone that cannot vibrate
// ignores it, and the phone's own vibration settings still apply.

import * as Haptics from 'expo-haptics';

const tap = (type: Haptics.NotificationFeedbackType) => void Haptics.notificationAsync(type).catch(() => undefined);

export const tapSaved = () => tap(Haptics.NotificationFeedbackType.Success);
export const tapFailed = () => tap(Haptics.NotificationFeedbackType.Error);
