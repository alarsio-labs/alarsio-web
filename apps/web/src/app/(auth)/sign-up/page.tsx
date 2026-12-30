import type { Metadata } from "next";
import { MIN_PASSWORD_LENGTH } from "@/lib/auth/password";
import Link from "next/link";
import { redirect } from "next/navigation";
import { signUp } from "../actions";
import { AuthField, AuthFoot, AuthNotice, AuthScene, AuthTitle } from "@/components/auth/scene";
import { GoogleButton } from "@/components/auth/google-button";
import { PasswordField } from "@/components/auth/password-field";
import { SubmitButton } from "@/components/auth/submit-button";
import { PendingLink } from "@/components/auth/pending-link";
import { IconBadge, InviteVisual } from "@/components/auth/visuals";
import { messageFor } from "@/lib/messages";
import { safeNextPath } from "@/lib/safe-redirect";

export const metadata: Metadata = { title: "Create account" };

export default async function SignUpPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const next = safeNextPath(params.next);
  const error = messageFor(params.error);
  const signInHref = `/sign-in?next=${encodeURIComponent(next)}`;
  if (!next.startsWith("/invite/")) redirect("/demo");

  return (
    <AuthScene tone="invite" visual={<InviteVisual />} mobileTop={<IconBadge kind="invite" />}>
      <AuthTitle title="Create your account" sub="Then you join the team that invited you." />
      {error && <AuthNotice kind="error">{error}</AuthNotice>}
      <GoogleButton next={next} />
      <form action={signUp}>
        <input type="hidden" name="next" value={next} />
        <AuthField label="Full name" name="full_name" autoComplete="name" required maxLength={120} placeholder="Ravi Deshmukh" />
        <AuthField label="Email" name="email" type="email" autoComplete="email" inputMode="email" required placeholder="you@company.in" />
        <PasswordField label="Password" name="password" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} meter />
        <label className="sx-check">
          <input type="checkbox" name="terms" required />
          <span>
            I agree to the <Link href="/terms">Terms</Link> and <Link href="/privacy">Privacy Policy</Link>.
          </span>
        </label>
        <SubmitButton label="Create account" pendingLabel="Creating your account…" />
      </form>
      <AuthFoot>
        <p>
          Have an account? <PendingLink href={signInHref}>Sign in</PendingLink>
        </p>
      </AuthFoot>
    </AuthScene>
  );
}
