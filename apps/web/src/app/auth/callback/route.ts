import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { ensureProfile } from "@/lib/profile";
import { safeNextPath } from "@/lib/safe-redirect";
import { signInPath } from "@/lib/auth/google";

// Google sends the person back here with a one-time code (ADR-074).
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const next = safeNextPath(params.get("next"));
  const back = (code: "google_failed" | "google_cancelled") => NextResponse.redirect(new URL(signInPath(code, next), request.url));

  if (params.get("error")) return back(params.get("error") === "access_denied" ? "google_cancelled" : "google_failed");
  const code = params.get("code");
  if (!code) return back("google_failed");

  const supabase = await supabaseServer();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user) return back("google_failed");

  await ensureProfile(supabase, data.user);
  return NextResponse.redirect(new URL(next, request.url));
}
