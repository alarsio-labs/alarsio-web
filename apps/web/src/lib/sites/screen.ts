import type { StatusTone } from "@/lib/app/status";
import type { SiteRecord } from "./rows";

// A site's status as a tag (docs/DESIGN.md section 4): a site that is running or done
// is ink; one not started, paused or archived is muted. None of them asks a manager
// to act, so none is red-deep.
const TONE: Record<SiteRecord["status"], StatusTone> = {
  active: "ink",
  completed: "ink",
  planned: "muted",
  paused: "muted",
  archived: "muted"
};

const WORD: Record<SiteRecord["status"], string> = {
  active: "Active",
  completed: "Completed",
  planned: "Planned",
  paused: "Paused",
  archived: "Archived"
};

// Whether a site may take records yet (ADR-062). A tag in the same words as the status chips:
// "needs approval" waits for the owner (amber), "rejected" is blocked (red).
const APPROVAL: Record<SiteRecord["approval_status"], { word: string; tone: StatusTone }> = {
  pending: { word: "Needs approval", tone: "action" },
  rejected: { word: "Rejected", tone: "attention" },
  approved: { word: "Approved", tone: "ink" }
};

export const approvalTag = (a: SiteRecord["approval_status"]) => APPROVAL[a];

export function siteTag(status: SiteRecord["status"]): { word: string; tone: StatusTone } {
  return { word: WORD[status], tone: TONE[status] };
}
