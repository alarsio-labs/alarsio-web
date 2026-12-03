import { describe, expect, it } from "vitest";
import manifest from "./manifest";

describe("web app manifest", () => {
  const m = manifest();

  it("opens as an app, in portrait, on the dashboard", () => {
    expect(m).toMatchObject({ display: "standalone", orientation: "portrait", start_url: "/overview", scope: "/", id: "/" });
  });

  it("lists 192 and 512 icons and a maskable one", () => {
    const icons = m.icons ?? [];
    expect(icons.map((i) => i.sizes)).toEqual(expect.arrayContaining(["192x192", "512x512"]));
    expect(icons.some((i) => i.purpose === "maskable")).toBe(true);
  });
});
