import { UUID } from "@/lib/uuid";

/** The `site` query parameter: a site id, or null when absent or not a UUID. */
export function siteFilter(raw: unknown): string | null {
  return typeof raw === "string" && UUID.test(raw) ? raw : null;
}
