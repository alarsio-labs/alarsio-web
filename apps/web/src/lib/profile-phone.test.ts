import { describe, expect, it } from "vitest";
import { parsePhone } from "./profile-phone";

describe("parsePhone", () => {
  it("treats blank or missing as not added", () => {
    for (const v of ["", "   ", undefined, null, ["9"]]) expect(parsePhone(v)).toEqual({ ok: true, phone: null });
  });

  it("accepts a normal number, trimmed", () => {
    expect(parsePhone(" +91 98765 43210 ")).toEqual({ ok: true, phone: "+91 98765 43210" });
    expect(parsePhone("022 555-0100")).toEqual({ ok: true, phone: "022 555-0100" });
  });

  it("refuses letters, too short and too long", () => {
    for (const v of ["abc12345", "12345", "1".repeat(21), "98765x43210", "(022) 555-0100"]) expect(parsePhone(v)).toEqual({ ok: false });
  });
});
