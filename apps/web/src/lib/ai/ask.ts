import Anthropic from "@anthropic-ai/sdk";
import { istToday } from "../attendance/time";
import { systemPrompt } from "./prompt";
import { isFailure, TOOLS } from "./tools";

// One question in, one answer out (ADR-064 R8). The model call is a parameter, so tests
// pass a fake and none of them makes a paid request.
export type Model = (request: Anthropic.MessageCreateParamsNonStreaming, signal: AbortSignal) => Promise<Anthropic.Message>;

export type AskResult = { answer: string } | { error: "timeout" | "failed" | "declined" | "too_long" | "too_many_steps" | "empty" };

export const ASK_MODEL = "claude-haiku-5-5";
const MAX_ROUNDS = 4;
const MAX_TOKENS = 2048;
// Under the route's maxDuration, so a slow model ends as our message and not a platform timeout.
const DEADLINE_MS = 50_000;

export async function askModel(args: {
  question: string;
  model: Model;
  run: (name: string, input: unknown) => Promise<unknown>;
}): Promise<AskResult> {
  const signal = AbortSignal.timeout(DEADLINE_MS);
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: args.question }];
  try {
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const res = await args.model(
        {
          model: ASK_MODEL,
          max_tokens: MAX_TOKENS,
          system: systemPrompt(istToday(new Date())),
          tools: TOOLS,
          output_config: { effort: "low" },
          messages
        },
        signal
      );
      if (res.stop_reason === "refusal") return { error: "declined" };
      if (res.stop_reason === "max_tokens") return { error: "too_long" };

      const uses = res.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
      if (res.stop_reason !== "tool_use" || uses.length === 0) {
        const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n").trim();
        return text ? { answer: text } : { error: "empty" };
      }

      // The whole reply goes back, thinking blocks included, as the API expects.
      messages.push({ role: "assistant", content: res.content });
      const results = await Promise.all(
        uses.map(async (use): Promise<Anthropic.ToolResultBlockParam> => {
          const out = await args.run(use.name, use.input);
          return { type: "tool_result", tool_use_id: use.id, content: JSON.stringify(out), is_error: isFailure(out) };
        })
      );
      messages.push({ role: "user", content: results });
    }
    return { error: "too_many_steps" };
  } catch (e) {
    // The name and status only: never the question or a row.
    console.error("ai ask failed:", e instanceof Error ? e.name : "unknown", e instanceof Anthropic.APIError ? e.status : "");
    return { error: signal.aborted || e instanceof Anthropic.APIConnectionTimeoutError ? "timeout" : "failed" };
  }
}
