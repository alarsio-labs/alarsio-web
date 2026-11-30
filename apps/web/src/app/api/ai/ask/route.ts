import { NextResponse, type NextRequest } from "next/server";
import { isOn } from "@/lib/flags";
import { askModel, type AskResult } from "@/lib/ai/ask";
import { anthropicModel } from "@/lib/ai/client";
import { runTool } from "@/lib/ai/tools";
import { ownedOrganization, UUID } from "@/lib/export/supabase";
import { supabaseServer } from "@/lib/supabase/server";

// A question can take a few model rounds; ask.ts stops itself before this.
export const maxDuration = 60;

const MAX_QUESTION = 500;

const json = (body: Record<string, unknown>, status: number) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

const FAILURES: Record<Extract<AskResult, { error: string }>["error"], [string, number]> = {
  timeout: ["The answer took too long. Please try a shorter question.", 504],
  failed: ["The answer could not be made right now. Please try again.", 502],
  declined: ["This question cannot be answered.", 502],
  too_long: ["The answer was too long. Please ask a smaller question.", 502],
  too_many_steps: ["This question needs too much data. Please ask a smaller question.", 502],
  empty: ["The answer could not be made right now. Please try again.", 502]
};

// ADR-064. The owner asks one question and gets one answer. Every read runs as the signed-in
// owner, so RLS decides what the model can see; the organisation comes from the owner check,
// never from the model.
export function GET() {
  return new NextResponse("Method Not Allowed", { status: 405, headers: { Allow: "POST" } });
}

export async function POST(request: NextRequest) {
  // A page on another site cannot spend the owner's questions. A missing Origin is refused too.
  if (request.headers.get("origin") !== request.nextUrl.origin) return json({ error: "Forbidden." }, 403);
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return json({ error: "Send JSON." }, 415);
  }

  const body: unknown = await request.json().catch(() => null);
  const { org, question } = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
  if (typeof org !== "string" || !UUID.test(org)) return json({ error: "Choose an organisation." }, 400);
  const text = typeof question === "string" ? question.trim() : "";
  if (text.length < 1 || text.length > MAX_QUESTION) {
    return json({ error: `Write a question of 1 to ${MAX_QUESTION} characters.` }, 400);
  }

  const supabase = await supabaseServer();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) return json({ error: "Please sign in." }, 401);

  // A non-member and a non-owner get the same answer.
  if (!(await ownedOrganization(supabase, org))) return json({ error: "Only the owner can ask." }, 403);

  // The flag hides the card; this keeps the route off too while the feature is off.
  const model = isOn("AI_ASK") ? anthropicModel() : null;
  if (!model) return json({ error: "Ask is not switched on." }, 503);

  // Counted before the model call, so a failed question still counts.
  const { error: limited } = await supabase.rpc("enforce_rate_limit", {
    p_key: "ask_ai",
    p_limit: 20,
    p_window: "1 hour"
  });
  if (limited) {
    return limited.code === "PT429"
      ? json({ error: "Too many questions. Please try again in a while." }, 429)
      : json({ error: "The answer could not be made right now. Please try again." }, 502);
  }

  const result = await askModel({ question: text, model, run: (name, input) => runTool(supabase, org, name, input) });
  if ("answer" in result) return json({ answer: result.answer }, 200);
  const [error, status] = FAILURES[result.error];
  return json({ error }, status);
}
