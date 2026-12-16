// The phone's side of push (ADR-075): the notification permission and the Expo push token.
// Owner: Identity (Manish). Expo APIs checked against the SDK 57 type files.

import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';

import type { PushDevice } from './push';

/** Show a notification that arrives while the app is open. Called once at start. */
export function showPushInForeground(): void {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

export const expoPushDevice: PushDevice = {
  async getToken() {
    try {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Alarsio',
        importance: AndroidImportance.DEFAULT,
      });
      let { status } = await Notifications.getPermissionsAsync();
      if (status !== 'granted') ({ status } = await Notifications.requestPermissionsAsync());
      if (status !== 'granted') return { kind: 'denied' };
      const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
      const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
      return { kind: 'token', token: data };
    } catch {
      // No Google services file in this build, or no network.
      return { kind: 'failed' };
    }
  },
};
