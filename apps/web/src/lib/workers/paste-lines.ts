// Reads pasted worker lines ("Ravi, 98765 43210") for the Add workers box.
// Pure on purpose: the box only shows what this returns, and the database
// (import_workers) still judges every row.

import { LIMITS, PAY_TYPES } from "./form";
import { MAX_IMPORT_ROWS } from "./roster-file";

export type PastedWorker = { full_name: string; phone: string; trade: string; pay_type: string };
export type PastedRoster = { rows: PastedWorker[]; lines: number[]; problems: string[] };

export const DEFAULT_TRADE = "Labour";
const DEFAULT_PAY = "daily";

// The same rule as workers.phone in the database.
const PHONE = /^[0-9+][0-9 ()-]{5,19}$/;
// A contact copied from a phone has no comma: "Ravi Kumar 98765 43210".
const NAME_THEN_PHONE = /^(.+?)[\s:-]*(\+?\d[\d ()-]{5,19})$/;

// The last 10 digits, so "+91 98765-43210" and "98765 43210" are the same phone.
const phoneKey = (phone: string) => phone.replace(/\D/g, "").slice(-10);

type Parts = { name: string; phone: string; trade: string; pay: string } | "too many";

function splitLine(line: string): Parts {
  if (!/[,;\t]/.test(line)) {
    const m = NAME_THEN_PHONE.exec(line);
    return { name: m?.[1]?.trim() ?? line, phone: m?.[2] ?? "", trade: "", pay: "" };
  }
  const [name = "", phone = "", trade = "", pay = "", ...rest] = line.split(/[,;\t]/).map((p) => p.trim());
  return rest.length > 0 ? "too many" : { name, phone, trade, pay };
}

export function readPastedWorkers(text: string): PastedRoster {
  const numbered = text
    .split(/\r?\n/)
    .map((raw, i) => ({ line: i + 1, text: raw.trim() }))
    .filter((l) => l.text !== "");
  if (numbered.length > MAX_IMPORT_ROWS) {
    return { rows: [], lines: [], problems: [`At most ${MAX_IMPORT_ROWS} workers per paste.`] };
  }

  const rows: PastedWorker[] = [];
  const lines: number[] = [];
  const problems: string[] = [];
  const seen = new Map<string, number>();

  for (const { line, text: t } of numbered) {
    const parts = splitLine(t);
    const problem = (msg: string) => problems.push(`Line ${line}: ${msg}`);
    if (parts === "too many") {
      problem("too many parts. Use name, phone, trade, pay.");
      continue;
    }
    const pay = (parts.pay || DEFAULT_PAY).toLowerCase();
    const trade = parts.trade || DEFAULT_TRADE;

    if (!parts.name) problem("the name is missing.");
    else if (parts.name.length > LIMITS.full_name) problem(`the name is over ${LIMITS.full_name} letters.`);
    else if (!parts.phone) problem("add a phone number after the name.");
    else if (!PHONE.test(parts.phone)) problem(`phone "${parts.phone}" looks wrong. Use a number like 98765 43210.`);
    else if (trade.length > LIMITS.trade) problem(`the trade is over ${LIMITS.trade} letters.`);
    else if (!(PAY_TYPES as readonly string[]).includes(pay)) problem("pay type must be daily or hourly.");
    else if (seen.has(phoneKey(parts.phone))) problem(`same phone as line ${seen.get(phoneKey(parts.phone))}.`);
    else {
      seen.set(phoneKey(parts.phone), line);
      rows.push({ full_name: parts.name, phone: parts.phone, trade, pay_type: pay });
      lines.push(line);
    }
  }
  return { rows, lines, problems };
}
