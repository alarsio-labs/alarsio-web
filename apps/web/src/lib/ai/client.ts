import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { Model } from "./ask";

// The key is read here, on the server, and nowhere else (ADR-064 R1). Null when it is not set.
export function anthropicModel(): Model | null {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return null;
  const client = new Anthropic({ apiKey, maxRetries: 1, timeout: 25_000 });
  return (request, signal) => client.messages.create(request, { signal });
}
