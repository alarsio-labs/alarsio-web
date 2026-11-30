import { describe, expect, it, vi } from "vitest";
import { askQuestion, QUESTION_MAX, STARTERS } from "./ask-client";

const ORG = "aaaaaaaa-0000-0000-0000-000000000001";
const FALLBACK = { error: "The answer could not be made right now. Please try again." };

const fake = (send: (url: string, init: RequestInit) => Promise<Response>) => vi.fn(send) as unknown as typeof fetch;
const reply = (status: number, body: string) => fake(async () => new Response(body, { status }));

describe("askQuestion", () => {
  it("posts the org and the question as JSON and returns the answer", async () => {
    const send = fake(async (_url, init) => {
      expect(init.method).toBe("POST");
      expect(JSON.parse(String(init.body))).toEqual({ org: ORG, question: "kitne sites?" });
      return new Response(JSON.stringify({ answer: "Two sites." }), { status: 200 });
    });
    expect(await askQuestion(ORG, "kitne sites?", send)).toEqual({ answer: "Two sites." });
    expect(send).toHaveBeenCalledWith("/api/ai/ask", expect.anything());
  });

  it("shows the route's plain message on a refusal", async () => {
    const send = reply(429, JSON.stringify({ error: "Too many questions." }));
    expect(await askQuestion(ORG, "q", send)).toEqual({ error: "Too many questions." });
  });

  it("falls back to a plain message when the reply is not ours", async () => {
    expect(await askQuestion(ORG, "q", reply(502, "<html>502</html>"))).toEqual(FALLBACK);
  });

  it("falls back when the network drops", async () => {
    const down = fake(async () => Promise.reject(new TypeError("fetch failed")));
    expect(await askQuestion(ORG, "q", down)).toEqual(FALLBACK);
  });

  it("does not take a 200 without an answer as an answer", async () => {
    expect(await askQuestion(ORG, "q", reply(200, "{}"))).toEqual(FALLBACK);
  });
});

describe("starters", () => {
  it("each fits the question limit", () => {
    expect(STARTERS.length).toBeGreaterThan(0);
    for (const s of STARTERS) expect(s.length).toBeLessThanOrEqual(QUESTION_MAX);
  });
});
