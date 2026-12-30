import { describe, expect, it } from "vitest";
import { DOCUMENT_MAX_BYTES, documentFields } from "./documents";

function form(over: { kind?: string; type?: string; size?: number; last4?: string; consent?: string } = {}) {
  const f = new FormData();
  f.set("kind", over.kind ?? "pan");
  f.set("file", new File([new Uint8Array(over.size ?? 10)], "a", { type: over.type ?? "image/png" }));
  f.set("last4", over.last4 ?? "");
  f.set("consent", over.consent ?? "on");
  return f;
}

describe("documentFields", () => {
  it("accepts a photo with consent", () => {
    expect(documentFields(form({ last4: "123f" }))).toMatchObject({ kind: "pan", last4: "123F", extension: "png" });
  });

  it("refuses what the database would refuse", () => {
    for (const bad of [{ kind: "passport" }, { type: "application/pdf" }, { size: 0 }, { size: DOCUMENT_MAX_BYTES + 1 }, { last4: "123456789012" }, { consent: "" }]) {
      expect(documentFields(form(bad))).toBeNull();
    }
  });
});
