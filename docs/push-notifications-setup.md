# Push notifications: one-time setup (ADR-075)

The code is ready. Pushes reach a phone only after these steps. Nothing here goes into git.

1. **Supabase** → Database → Extensions → turn on `pg_net` (on by default for new projects).
   Apply the two new migrations (`20261206130000`, `20261206130100`).
2. **Firebase** → create a project → add an Android app with package `in.alarsio.app` →
   download `google-services.json`. Put it in `apps/mobile/` (it is not a secret, but keep it out of git
   until the team agrees) and add `"googleServicesFile": "./google-services.json"` under `android` in `app.json`.
3. Firebase → Project settings → Service accounts → Generate new private key.
   Run `eas credentials` → Android → Google Service Account → FCM V1 → upload that key. The key stays in EAS.
4. Rebuild the APK (`expo-notifications` is a native module). Update `PILOT_APK_URL` after.

Check: sign in on the phone → allow notifications → More → Settings shows "Turn off notifications".
Then lock a wage period as an accountant: the owner's phone gets "A wage period was locked."

If nothing arrives: Expo push tool at https://expo.dev/notifications takes the token
(`select push_tokens from profiles where id = '<user id>'` in the SQL editor) and tells you what failed.
