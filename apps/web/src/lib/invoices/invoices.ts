// Company invoice with GST (ADR-094, #482): what the form accepts and how an invoice prints. The
// money is worked out by save_client_invoice() in the database, not here.

/** GST state codes: the first two digits of a GSTIN. */
export const STATES: readonly (readonly [code: string, name: string])[] = [
  ["35", "Andaman and Nicobar Islands"], ["37", "Andhra Pradesh"], ["12", "Arunachal Pradesh"], ["18", "Assam"],
  ["10", "Bihar"], ["04", "Chandigarh"], ["22", "Chhattisgarh"], ["26", "Dadra and Nagar Haveli and Daman and Diu"],
  ["07", "Delhi"], ["30", "Goa"], ["24", "Gujarat"], ["06", "Haryana"], ["02", "Himachal Pradesh"],
  ["01", "Jammu and Kashmir"], ["20", "Jharkhand"], ["29", "Karnataka"], ["32", "Kerala"], ["38", "Ladakh"],
  ["31", "Lakshadweep"], ["23", "Madhya Pradesh"], ["27", "Maharashtra"], ["14", "Manipur"], ["17", "Meghalaya"],
  ["15", "Mizoram"], ["13", "Nagaland"], ["21", "Odisha"], ["34", "Puducherry"], ["03", "Punjab"],
  ["08", "Rajasthan"], ["11", "Sikkim"], ["33", "Tamil Nadu"], ["36", "Telangana"], ["16", "Tripura"],
  ["09", "Uttar Pradesh"], ["05", "Uttarakhand"], ["19", "West Bengal"], ["97", "Other Territory"]
];

export const stateName = (code: string): string => STATES.find(([c]) => c === code)?.[1] ?? code;

export const GST_RATES_BP = [0, 500, 1200, 1800, 2800, 4000] as const;
export const DEFAULT_GST_BP = 1800;
export const DEFAULT_SAC = "9954";
export const GSTIN_PATTERN = "[0-9]{2}[A-Za-z]{5}[0-9]{4}[A-Za-z][1-9A-Za-z][Zz][0-9A-Za-z]";

export const INVOICE_SELECT =
  "id, org_id, site_id, kind, corrects_id, status, number, invoice_date, seller_name, seller_address, seller_gstin, seller_state, client_name, client_address, client_gstin, client_state, supply_state, gst_rate_bp, taxable_paise, cgst_paise, sgst_paise, igst_paise, round_off_paise, total_paise";
export const LINE_SELECT = "id, position, description, sac, quantity, unit, rate_paise, amount_paise";

export type InvoiceRow = {
  id: string;
  org_id: string;
  site_id: string;
  kind: "invoice" | "credit_note";
  corrects_id: string | null;
  status: "draft" | "issued";
  number: string | null;
  invoice_date: string;
  seller_name: string;
  seller_address: string;
  seller_gstin: string | null;
  seller_state: string;
  client_name: string;
  client_address: string;
  client_gstin: string | null;
  client_state: string;
  supply_state: string;
  gst_rate_bp: number;
  taxable_paise: number;
  cgst_paise: number;
  sgst_paise: number;
  igst_paise: number;
  round_off_paise: number;
  total_paise: number;
};

export type LineRow = {
  id: string;
  position: number;
  description: string;
  sac: string;
  quantity: number;
  unit: string;
  rate_paise: number;
  amount_paise: number;
};

export type InvoiceInput = {
  invoice_date: string;
  corrects_id: string | null;
  seller_name?: string;
  seller_address?: string;
  seller_gstin?: string;
  seller_state?: string;
  client_name?: string;
  client_address?: string;
  client_gstin?: string;
  client_state?: string;
  supply_state?: string;
  gst_rate_bp?: number;
};
export type LineInput = { description: string; sac: string; quantity: number; unit: string; rate_paise: number };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

const text = (v: unknown, max: number): string | null => {
  const s = typeof v === "string" ? v.trim() : "";
  return s.length >= 1 && s.length <= max ? s : null;
};
const state = (v: unknown): string | null => (STATES.some(([c]) => c === v) ? (v as string) : null);

/** Empty is allowed; otherwise a GSTIN of that state. Null when it is neither. */
export function gstin(v: unknown, stateCode: string): string | null {
  const s = typeof v === "string" ? v.trim().toUpperCase() : "";
  if (s === "") return "";
  return GSTIN.test(s) && s.startsWith(stateCode) ? s : null;
}

export function ratePaise(v: unknown): number | null {
  if (typeof v !== "string" || !/^\d{1,9}(\.\d{1,2})?$/.test(v.trim())) return null;
  const [rupees, fraction = ""] = v.trim().split(".");
  return Number(rupees) * 100 + Number(fraction.padEnd(2, "0"));
}

export function quantity(v: unknown): number | null {
  if (typeof v !== "string" || !/^\d{1,7}(\.\d{1,3})?$/.test(v.trim())) return null;
  return Number(v) > 0 ? Number(v) : null;
}

/** The lines of the form. A row left wholly empty is skipped. */
export function parseLines(form: FormData): LineInput[] | null {
  const column = (name: string) => form.getAll(name).map((v) => (typeof v === "string" ? v.trim() : ""));
  const descriptions = column("line_description");
  const sacs = column("line_sac");
  const quantities = column("line_quantity");
  const units = column("line_unit");
  const rates = column("line_rate");
  const lines: LineInput[] = [];
  for (let i = 0; i < descriptions.length; i += 1) {
    if (!descriptions[i] && !quantities[i] && !rates[i]) continue;
    const description = text(descriptions[i], 500);
    const unit = text(units[i], 20);
    const sac = sacs[i] || DEFAULT_SAC;
    const q = quantity(quantities[i]);
    const rate = ratePaise(rates[i]);
    if (!description || !unit || !/^\d{4,8}$/.test(sac) || q === null || rate === null) return null;
    lines.push({ description, sac, quantity: q, unit, rate_paise: rate });
  }
  return lines.length >= 1 && lines.length <= 100 ? lines : null;
}

/** The header of the form. A credit note sends only its date: the rest comes from its invoice. */
export function parseInvoice(form: FormData, correctsId: string | null): InvoiceInput | null {
  const date = form.get("invoice_date");
  if (typeof date !== "string" || !DATE.test(date)) return null;
  if (correctsId) return { invoice_date: date, corrects_id: correctsId };

  const sellerState = state(form.get("seller_state"));
  const clientState = state(form.get("client_state"));
  const supplyState = state(form.get("supply_state"));
  const rate = Number(form.get("gst_rate_bp"));
  const sellerName = text(form.get("seller_name"), 200);
  const sellerAddress = text(form.get("seller_address"), 500);
  const clientName = text(form.get("client_name"), 200);
  const clientAddress = text(form.get("client_address"), 500);
  if (!sellerState || !clientState || !supplyState || !(GST_RATES_BP as readonly number[]).includes(rate)) return null;
  if (!sellerName || !sellerAddress || !clientName || !clientAddress) return null;
  const sellerGstin = gstin(form.get("seller_gstin"), sellerState);
  const clientGstin = gstin(form.get("client_gstin"), clientState);
  if (sellerGstin === null || clientGstin === null) return null;

  return {
    invoice_date: date,
    corrects_id: null,
    seller_name: sellerName,
    seller_address: sellerAddress,
    seller_gstin: sellerGstin,
    seller_state: sellerState,
    client_name: clientName,
    client_address: clientAddress,
    client_gstin: clientGstin,
    client_state: clientState,
    supply_state: supplyState,
    gst_rate_bp: rate
  };
}

/** Always two decimals, in Indian grouping: an invoice column lines up. */
export function money(paise: number): string {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2 }).format(paise / 100);
}

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

// Indian counting: crore, lakh, thousand, hundred.
function words(n: number): string {
  if (n < 20) return ONES[n] ?? "";
  if (n < 100) return [TENS[Math.floor(n / 10)], ONES[n % 10]].filter(Boolean).join(" ");
  const [size, name] = n >= 10_000_000 ? [10_000_000, "Crore"] : n >= 100_000 ? [100_000, "Lakh"] : n >= 1000 ? [1000, "Thousand"] : [100, "Hundred"];
  return [words(Math.floor(n / size)), name, words(n % size)].filter(Boolean).join(" ");
}

export function amountInWords(paise: number): string {
  const rupees = Math.floor(paise / 100);
  const rest = paise % 100;
  const main = `Rupees ${words(rupees) || "Zero"}`;
  return rest ? `${main} and ${words(rest)} Paise Only` : `${main} Only`;
}

export function invoiceErrorCode(sqlstate: string | undefined) {
  switch (sqlstate) {
    case "42501":
      return "invoice_forbidden";
    case "PS411":
      return "invoice_off";
    case "55000":
      return "invoice_locked";
    case "23502":
      return "invoice_gstin";
    case "23514":
      return "invoice_credit";
    default:
      return "invoice_input";
  }
}
