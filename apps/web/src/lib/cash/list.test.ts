import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { readRequestPhotos } from "./list";

function fakeSupabase(read: { data: unknown; error: unknown }) {
  const query = {
    select: vi.fn(() => query),
    order: vi.fn(() => query),
    eq: vi.fn(() => query),
    not: vi.fn(() => query),
    in: vi.fn(() => query),
    then: (done: (value: unknown) => void) => done(read)
  };
  const createSignedUrls = vi.fn(async (paths: string[]) => ({ data: paths.map((path) => ({ path, signedUrl: `signed:${path}` })) }));
  const client = { from: () => query, storage: { from: () => ({ createSignedUrls }) } };
  return { client: client as unknown as SupabaseClient, query, createSignedUrls };
}

const photos = [
  { request_id: "r1", storage_path: "a.jpg" },
  { request_id: "r1", storage_path: "b.jpg" },
  { request_id: "other", storage_path: "c.jpg" }
];

describe("readRequestPhotos", () => {
  it("reads by request id and signs only the wanted photos", async () => {
    const { client, query, createSignedUrls } = fakeSupabase({ data: photos, error: null });
    const result = await readRequestPhotos(client, ["r1"]);
    expect(query.in).toHaveBeenCalledWith("request_id", ["r1"]);
    expect(createSignedUrls).toHaveBeenCalledWith(["a.jpg", "b.jpg"], 3600);
    expect(result).toEqual({ links: new Map([["r1", ["signed:a.jpg", "signed:b.jpg"]]]), failed: false });
  });

  it("reads by site when one is given", async () => {
    const { client, query } = fakeSupabase({ data: photos, error: null });
    await readRequestPhotos(client, ["r1"], "site-1");
    expect(query.eq).toHaveBeenCalledWith("site_id", "site-1");
    expect(query.in).not.toHaveBeenCalled();
  });

  it("says when the read fails", async () => {
    const { client } = fakeSupabase({ data: null, error: { message: "no" } });
    expect(await readRequestPhotos(client, ["r1"])).toEqual({ links: new Map(), failed: true });
  });
});
