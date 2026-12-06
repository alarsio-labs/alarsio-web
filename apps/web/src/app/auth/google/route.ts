import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { publicEnv } from "@/lib/env";
import { safeNextPath } from "@/lib/safe-redirect";
import { rememberInvite } from "@/lib/auth/pending-invite";
import { signInPath } from "@/lib/auth/google";

// "Continue with Google" is a link to this route, not a form: a form post that is answered
// with a redirect to another site is blocked by form-action 'self' (ADR-074).
export async function GET(request: NextRequest) {
  const next = safeNextPath(request.nextUrl.searchParams.get("next"));
  await rememberInvite(next);
  const supabase = await supabaseServer();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${publicEnv().siteUrl}/auth/callback?next=${encodeURIComponent(next)}`,
      queryParams: { prompt: "select_account" }
    }
  });
  if (error || !data.url) return NextResponse.redirect(new URL(signInPath("google_failed", next), request.url));
  return NextResponse.redirect(data.url);
}
