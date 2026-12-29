import { describe, expect, it } from "vitest";
import { amountInWords, gstin, money, parseInvoice, parseLines } from "./invoices";

const form = (entries: [string, string][]) => {
  const f = new FormData();
  for (const [k, v] of entries) f.append(k, v);
  return f;
};

const line = (description: string, quantity: string, rate: string, sac = ""): [string, string][] => [
  ["line_description", description],
  ["line_sac", sac],
  ["line_quantity", quantity],
  ["line_unit", "cum"],
  ["line_rate", rate]
];

describe("company invoice (#482)", () => {
  it("writes the total in words, in lakh and crore", () => {
    expect(amountInWords(296_300)).toBe("Rupees Two Thousand Nine Hundred Sixty Three Only");
    expect(amountInWords(1_234_567_800)).toBe("Rupees One Crore Twenty Three Lakh Forty Five Thousand Six Hundred Seventy Eight Only");
    expect(amountInWords(10_000_000_000)).toBe("Rupees Ten Crore Only");
    expect(amountInWords(150)).toBe("Rupees One and Fifty Paise Only");
    expect(amountInWords(0)).toBe("Rupees Zero Only");
  });

  it("shows money with two decimals in Indian grouping", () => {
    expect(money(12_345_600)).toBe("₹1,23,456.00");
  });

  it("takes a GSTIN only for its own state", () => {
    expect(gstin("27abcde1234f1z5", "27")).toBe("27ABCDE1234F1Z5");
    expect(gstin("", "27")).toBe("");
    expect(gstin("29ABCDE1234F1Z5", "27")).toBeNull();
    expect(gstin("27ABCDE", "27")).toBeNull();
  });

  it("reads the lines, skips an empty row and refuses a half-filled one", () => {
    expect(parseLines(form([...line("Brickwork", "2.5", "1000.33"), ...line("", "", "")]))).toEqual([
      { description: "Brickwork", sac: "9954", quantity: 2.5, unit: "cum", rate_paise: 100_033 }
    ]);
    expect(parseLines(form(line("Brickwork", "", "10")))).toBeNull();
    expect(parseLines(form(line("Brickwork", "0", "10")))).toBeNull();
    expect(parseLines(form(line("Brickwork", "1", "10.999")))).toBeNull();
    expect(parseLines(form(line("", "", "")))).toBeNull();
  });

  it("needs only a date for a credit note, and everything for an invoice", () => {
    const date: [string, string] = ["invoice_date", "2026-12-29"];
    expect(parseInvoice(form([date]), "abc")).toEqual({ invoice_date: "2026-12-29", corrects_id: "abc" });
    expect(parseInvoice(form([date]), null)).toBeNull();
    const full: [string, string][] = [
      date,
      ["seller_name", "Org"], ["seller_address", "Pune"], ["seller_gstin", ""], ["seller_state", "27"],
      ["client_name", "Client"], ["client_address", "Goa"], ["client_gstin", ""], ["client_state", "30"],
      ["supply_state", "27"], ["gst_rate_bp", "1800"]
    ];
    expect(parseInvoice(form(full), null)).toMatchObject({ seller_name: "Org", supply_state: "27", gst_rate_bp: 1800 });
    expect(parseInvoice(form([...full.filter(([k]) => k !== "gst_rate_bp"), ["gst_rate_bp", "1700"]]), null)).toBeNull();
  });
});
