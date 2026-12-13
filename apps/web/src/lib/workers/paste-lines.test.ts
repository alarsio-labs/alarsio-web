import { describe, expect, it } from "vitest";
import { readPastedWorkers } from "./paste-lines";

const ravi = { full_name: "Ravi", phone: "98765 43210", trade: "Labour", pay_type: "daily" };

describe("readPastedWorkers", () => {
  it("reads name and phone, and gives the default trade and pay", () => {
    expect(readPastedWorkers("Ravi, 98765 43210")).toEqual({ rows: [ravi], lines: [1], problems: [] });
  });

  it("returns nothing for empty text", () => {
    expect(readPastedWorkers("  \n \n")).toEqual({ rows: [], lines: [], problems: [] });
  });

  it("takes comma, semicolon and tab as the separator, and trims every part", () => {
    const r = readPastedWorkers("Ravi ,98765 43210\nSita;  91234 56789\nAmit\t99999 88888");
    expect(r.problems).toEqual([]);
    expect(r.rows.map((w) => [w.full_name, w.phone])).toEqual([
      ["Ravi", "98765 43210"],
      ["Sita", "91234 56789"],
      ["Amit", "99999 88888"]
    ]);
  });

  it("reads a phone contact line with no separator: the last number is the phone", () => {
    const r = readPastedWorkers("Ravi Kumar 98765 43210\nSita: +91 91234 56789\nAmit - 99999-88888");
    expect(r.problems).toEqual([]);
    expect(r.rows.map((w) => [w.full_name, w.phone])).toEqual([
      ["Ravi Kumar", "98765 43210"],
      ["Sita", "+91 91234 56789"],
      ["Amit", "99999-88888"]
    ]);
  });

  it("takes an optional trade and pay type, and lowercases the pay type", () => {
    const r = readPastedWorkers("Ravi, 98765 43210, Mason, Hourly\nSita, 91234 56789, Helper");
    expect(r.rows[0]).toEqual({ ...ravi, trade: "Mason", pay_type: "hourly" });
    expect(r.rows[1]).toMatchObject({ trade: "Helper", pay_type: "daily" });
  });

  it("uses the defaults for a blank trade or pay part", () => {
    expect(readPastedWorkers("Ravi, 98765 43210, , ").rows[0]).toEqual(ravi);
  });

  it("skips blank lines, handles Windows line breaks, and counts lines as typed", () => {
    const r = readPastedWorkers("Ravi, 98765 43210\r\n\r\nSita, 91234 56789\r\n");
    expect(r.rows.map((w) => w.full_name)).toEqual(["Ravi", "Sita"]);
    expect(r.lines).toEqual([1, 3]);
  });

  it("keeps Hindi names", () => {
    expect(readPastedWorkers("रवि कुमार, 98765 43210").rows[0]?.full_name).toBe("रवि कुमार");
  });

  it("names the line of each problem", () => {
    const r = readPastedWorkers(
      ["Ravi", ", 98765 43210", "Sita, 12", "Amit, 98765 43211, , weekly", "Dev, 98765 43212, a, daily, extra", `${"x".repeat(121)}, 98765 43213`, `Raj, 98765 43214, ${"t".repeat(61)}`].join("\n")
    );
    expect(r.problems).toEqual([
      "Line 1: add a phone number after the name.",
      "Line 2: the name is missing.",
      'Line 3: phone "12" looks wrong. Use a number like 98765 43210.',
      "Line 4: pay type must be daily or hourly.",
      "Line 5: too many parts. Use name, phone, trade, pay.",
      "Line 6: the name is over 120 letters.",
      "Line 7: the trade is over 60 letters."
    ]);
  });

  it("flags the same phone twice, even with a +91 or different spacing", () => {
    const r = readPastedWorkers("Ravi, 98765 43210\nSita, +91 98765-43210");
    expect(r.problems).toEqual(["Line 2: same phone as line 1."]);
  });

  it("refuses more than 1000 workers in one paste", () => {
    const text = Array.from({ length: 1001 }, (_, i) => `W${i}, 9${String(i).padStart(9, "0")}`).join("\n");
    expect(readPastedWorkers(text)).toEqual({ rows: [], lines: [], problems: ["At most 1000 workers per paste."] });
  });
});
