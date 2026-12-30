import { afterEach, describe, expect, it, vi } from "vitest";
import { timeoutFetch } from "./timeout-fetch";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("timeoutFetch", () => {
  it.each([
    ["https://example.test/rest/v1/sites", 20_000],
    ["https://example.test/storage/v1/object/photos/a.jpg", 60_000]
  ])("limits %s", async (url, ms) => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response()));
    await timeoutFetch(url);
    expect(timeout).toHaveBeenCalledWith(ms);
  });

  it("still obeys the caller's own signal", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response());
    vi.stubGlobal("fetch", fetch);
    const caller = new AbortController();
    await timeoutFetch("https://example.test/rest/v1/sites", { signal: caller.signal });
    caller.abort();
    expect(fetch.mock.calls[0]![1].signal.aborted).toBe(true);
  });
});
