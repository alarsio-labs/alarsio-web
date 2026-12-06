# Google sign-in: one-time setup (ADR-074)

The code is ready. Google sign-in works only after these steps. Nothing here goes into git.

1. **Google Cloud Console** → pick or create a project → APIs & Services → OAuth consent screen.
   Set the app name "Alarsio", your support email, and the scopes `email`, `profile`, `openid`.
2. Credentials → Create credentials → OAuth client ID → **Web application**.
   Authorised redirect URI: `https://<project-ref>.supabase.co/auth/v1/callback`.
   Copy the client ID and the client secret.
3. **Supabase** → Authentication → Providers → Google → turn it on → paste the client ID and secret → Save.
4. Supabase → Authentication → URL Configuration → Redirect URLs. Add:
   - `https://www.alarsio.com/auth/callback`
   - `http://localhost:3000/auth/callback`
   - `alarsio://auth/callback`
5. Supabase → Authentication → Sign In / Providers → keep "Allow manual linking" off and
   "Confirm email" on. A Google account is linked to an existing user by the same verified email.
6. Rebuild the phone app (`expo-web-browser` is a new native module):
   `eas build --platform android --profile <pilot profile>`. Then update `PILOT_APK_URL`.

Check: open the web sign-in page → "Continue with Google" → pick an account → you land on the dashboard.
On the phone: Sign in → "Continue with Google" → the browser opens → you return to the app signed in.

An Android OAuth client (package `in.alarsio.app` + SHA-1) is not needed: the phone goes through the
web client and Supabase, not Google's native sign-in.
