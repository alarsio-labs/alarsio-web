import { describe, expect, it } from "vitest";
import { readAll } from "./read-all";

// Like PostgREST: a request returns at most 1000 rows, whatever it asks for.
function table(size: number) {
  const asked: [number, number][] = [];
  const page = async (from: number, to: number) => {
    asked.push([from, to]);
    const end = Math.min(size, to + 1, from + 1000);
    return { data: Array.from({ length: Math.max(0, end - from) }, (_, i) => from + i), error: null };
  };
  return { page, asked };
}

describe("readAll", () => {
  it("reads past the 1000-row cap", async () => {
    const t = table(2500);
    expect((await readAll(t.page)).data).toHaveLength(2500);
    expect(t.asked).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
  });

  it("stops at the limit, so a full result means the list was cut", async () => {
    const t = table(9000);
    expect((await readAll(t.page, 5000)).data).toHaveLength(5000);
    expect((await readAll(t.page, 5001)).data).toHaveLength(5001);
  });

  it("asks once for a short list", async () => {
    const t = table(3);
    expect((await readAll(t.page, 5000)).data).toEqual([0, 1, 2]);
    expect(t.asked).toHaveLength(1);
  });

  it("returns no rows when a later page fails, never a part of the list", async () => {
    const page = async (from: number) =>
      from === 0 ? { data: Array.from({ length: 1000 }, () => 1), error: null } : { data: null, error: { message: "boom" } };
    expect(await readAll(page)).toEqual({ data: null, error: { message: "boom" } });
  });
});
