export const STARTERS = ["aaj kitne log site pe the?", "which site is low on cement?", "kal ki report kis site ne nahi bheji?"];

export const QUESTION_MAX = 500;

export type Answer = { answer: string } | { error: string };

const FALLBACK = "The answer could not be made right now. Please try again.";

// The route's own message is plain English, so it is shown as it is. Anything else
// (a network drop, an error page) gets the fallback.
export async function askQuestion(org: string, question: string, send: typeof fetch = fetch): Promise<Answer> {
  try {
    const res = await send("/api/ai/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ org, question })
    });
    const body: unknown = await res.json().catch(() => null);
    const { answer, error } = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
    if (res.ok && typeof answer === "string") return { answer };
    return { error: typeof error === "string" ? error : FALLBACK };
  } catch {
    return { error: FALLBACK };
  }
}
