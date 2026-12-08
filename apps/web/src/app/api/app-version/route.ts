import { NextResponse } from "next/server";
import { apkHref, PILOT_APK } from "@/lib/site/download";

// ADR-079. The newest pilot version, for the phone's update check. Public, the same for everyone,
// and it holds no link: the phone opens its own download page.
export function GET() {
  // PILOT_APK describes the built-in link only. A deploy that points the download elsewhere cannot vouch for a version.
  const version = apkHref(process.env.NEXT_PUBLIC_APK_URL) ? null : PILOT_APK.version;
  return NextResponse.json({ version }, { headers: { "Cache-Control": "public, max-age=3600" } });
}
