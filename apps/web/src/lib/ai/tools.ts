import type Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { attendanceDays, materialBalances, reportStatus, wageDays, type Failure } from "./reads";

// What the model may call (ADR-064): four reads and nothing else. The organisation is not
// an argument: the route fixes it after the owner check.

const SITE = { type: "string", description: "Optional. A site id taken from an earlier result. Leave out for every site." } as const;
const DATE = (what: string) => ({ type: "string", description: `${what} as YYYY-MM-DD.` }) as const;

export const TOOLS: Anthropic.Tool[] = [
  {
    name: "daily_report_status",
    description:
      "Which sites filed a daily report on one date, with headcount and whether a serious blocker or safety incident was flagged. " +
      "Also lists the active sites that filed nothing. Defaults to today.",
    input_schema: { type: "object", properties: { date: DATE("The report date"), site_id: SITE } }
  },
  {
    name: "approved_attendance_days",
    description:
      "Worker attendance per site over a date range of up to 31 days: present, half-day, absent and leave counts (worker-days) and overtime hours. " +
      "Only approved days count. Defaults to today. For 'how many people were at the site', add present and half_day.",
    input_schema: { type: "object", properties: { from: DATE("First day"), to: DATE("Last day"), site_id: SITE } }
  },
  {
    name: "material_balances",
    description:
      "Material stock per site with its low-stock threshold, and whether each is negative, low or ok. Negative and low come first. " +
      "Use low_only to see only what needs attention.",
    input_schema: { type: "object", properties: { site_id: SITE, low_only: { type: "boolean", description: "True to list only low or negative stock." } } }
  },
  {
    name: "wage_days",
    description:
      "Payable days and overtime hours per site for one wage period (the newest unless period_id is given). Days and hours only, never amounts.",
    input_schema: { type: "object", properties: { period_id: { type: "string", description: "Optional. A wage period id. Leave out for the newest." } } }
  }
];

type Read = (sb: SupabaseClient, org: string, args: Record<string, unknown>) => Promise<unknown>;
const READS = new Map<string, Read>([
  ["daily_report_status", reportStatus],
  ["approved_attendance_days", attendanceDays],
  ["material_balances", materialBalances],
  ["wage_days", wageDays]
]);

const rec = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export const isFailure = (v: unknown): v is Failure => rec(v) && typeof v.error === "string";

// A name the model made up, or an input that is not an object, never reaches Supabase.
export async function runTool(sb: SupabaseClient, org: string, name: string, input: unknown): Promise<unknown> {
  const read = READS.get(name);
  if (!read) return { error: "Unknown tool." };
  if (!rec(input)) return { error: "The tool input must be an object." };
  try {
    return await read(sb, org, input);
  } catch {
    return { error: "The data could not be read right now." };
  }
}
