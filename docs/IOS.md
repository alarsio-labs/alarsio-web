# Alarsio on iOS

No paid Apple account yet. This page covers the free route (Expo Go on a borrowed iPhone) and the paid route for later.

The Android APK is still the pilot build. iOS is not a supported release until the paid steps below are done.

## 1. Test on a borrowed iPhone, from Windows

A Windows PC cannot run the iOS simulator. Use a real iPhone with Expo Go.

1. On the iPhone, install **Expo Go** from the App Store.
2. In Expo Go, check that it supports **SDK 57** (this app's SDK). If the store version only supports a newer SDK, it will refuse to open the app. Do not borrow the phone before you have checked.
3. Put the PC and the iPhone on the same Wi-Fi.
4. In `apps/mobile`, copy the Supabase values from `.env.example` into `.env.local` (`EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`).
5. Log in to Expo on the PC: `npx expo login`. Expo Go also needs a login, with the same account (avatar icon on the Home tab). Expo made this required in September 2026.
6. From the repo root, run `pnpm dev --filter=mobile`.
7. Scan the QR code in the terminal with the iPhone **Camera** app. Tap the banner. Expo Go opens the app.
8. If the phone cannot reach the PC (office or college Wi-Fi often blocks it), stop, go to `apps/mobile` and run `npx expo start --tunnel` (Expo may ask to install a tunnel package: say yes).

Notes:

- `pnpm --filter=mobile ios` (`expo start --ios`) only works on a Mac. On Windows, always use the QR code.
- Edit code, save, and the app reloads on the phone.
- Allow the Windows Firewall prompt for Node on private networks.

## 2. What works in Expo Go

Everything the app uses today is inside Expo Go, so no development build is needed for testing:

| Feature | Library | In Expo Go |
| :-- | :-- | :-- |
| Offline outbox | `expo-sqlite` | Yes |
| Check in / out location | `expo-location` (when in use only) | Yes |
| Report photos | `expo-image-picker`, `expo-image-manipulator`, `expo-file-system` | Yes |
| Session storage | `expo-secure-store`, `@react-native-async-storage/async-storage` | Yes |
| Offline detection | `@react-native-community/netinfo` | Yes |
| Date picker | `@react-native-community/datetimepicker` | Yes (inline on iOS) |
| Fonts, i18n, router | `expo-font`, `i18next`, `expo-router` | Yes |

What differs in Expo Go:

- **Permission text.** The camera, photos and location messages from `app.json` are used only in a real build. Expo Go shows its own text.
- **Name, icon, bundle id.** The app appears as a project inside Expo Go, not as "Alarsio" with `in.alarsio.app`.
- **`alarsio://` links.** Expo Go uses `exp://` links, so deep links with the `alarsio` scheme do not open the app. Test those in a real build.
- **Android-only config** (`plugins/with-arm-only.js`, the `android` block) is ignored on iOS.

A development build (`eas build --profile development -p ios`) is needed only if we add a native library Expo Go does not include. It needs the paid account.

## 3. Paid route, for later

Needs: a Mac is **not** required (EAS builds in the cloud), but an Apple Developer Program membership is: **US$99 per year**.

1. Join the Apple Developer Program with the owner's Apple ID.
2. Create the app in App Store Connect with bundle id `in.alarsio.app` (set in `apps/mobile/app.json`).
3. Add an iOS profile to `apps/mobile/eas.json` (for example `production`, `distribution: store`).
4. Build: `eas build -p ios --profile production`. EAS makes the certificates and provisioning profile.
5. Submit: `eas submit -p ios`. The build goes to App Store Connect.
6. **TestFlight**: add internal testers first (up to 100, no review). External testers need a short Apple beta review.
7. Submit for App Store review when the checklist below is done.

### App Store review checklist

- [ ] **Privacy labels** in App Store Connect. Data we collect: precise location (check in/out), photos (daily reports), name and email or phone (account), user content. Not used for tracking.
- [ ] **Privacy policy URL**: `https://alarsio.com/privacy`. Keep it in step with the labels.
- [ ] **Account deletion inside the app.** Apple requires it for any app with sign-up. **Not built yet.** The app and the web have no delete-account feature today. Needs its own issue and spec (it touches Identity, Workforce and the retention rules) before submission.
- [ ] **Demo login for the reviewer.** A working owner or supervisor account with sample data, in the App Review notes. The app is invite-only, so without this Apple cannot get in.
- [ ] **Permission strings** are clear and say why (already in `app.json`: location only when in use, camera and photos for the daily report).
- [ ] Screenshots for 6.7-inch and 6.1-inch iPhones (no iPad: `supportsTablet` is `false`).
- [ ] Age rating questionnaire, support URL, app description.
- [ ] Export compliance: answered by `ITSAppUsesNonExemptEncryption: false` in `app.json`. Confirm that is still true.
- [ ] Review notes explain the app is for construction contractors and needs an invite.
- [ ] Remove or hide any Android-only wording (APK, Play Store, Chrome) shown inside the iOS app. The About and download screens should be checked.
