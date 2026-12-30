import { NextResponse } from "next/server";
import { publicEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

const reply = (body: { ok: boolean; ms?: number }, status: number) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

// For an uptime monitor: is the database answering? Public, so it says nothing else. It reads no
// rows with the publishable key; Postgres refusing that read (42501) still means the database answered.
export async function GET() {
  const start = Date.now();
  try {
    const { url, key } = publicEnv();
    const res = await fetch(`${url}/rest/v1/organizations?select=id&limit=0`, {
      headers: { apikey: key },
      cache: "no-store",
      signal: AbortSignal.timeout(5_000)
    });
    if (res.ok || ((await res.json()) as { code?: unknown } | null)?.code === "42501") {
      return reply({ ok: true, ms: Date.now() - start }, 200);
    }
    console.error("health check: database read failed", res.status);
  } catch (error) {
    console.error("health check: database unreachable", error instanceof Error ? error.name : "unknown");
  }
  return reply({ ok: false }, 503);
}
