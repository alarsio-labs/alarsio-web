// The app's appearance, wired to the phone: AsyncStorage for the saved choice. Kept apart from
// ui/appearance.ts so that file needs no native module.

import AsyncStorage from '@react-native-async-storage/async-storage';

import { initAppearance, setAppearance, type Appearance } from '../ui/appearance';

export const startAppearance = () => initAppearance(AsyncStorage);

export const changeAppearance = (appearance: Appearance) => void setAppearance(appearance, AsyncStorage);
