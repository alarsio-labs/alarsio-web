// Team tasks (ADR-092, #481). Reads what a form sent and what task_list returns. The view works out
// the days late and the bucket on India's date, so nothing here counts days.

export const BUCKETS = ["overdue", "due_today", "upcoming", "done"] as const;
export type Bucket = (typeof BUCKETS)[number];

export type TaskRow = {
  id: string;
  site_id: string;
  title: string;
  assignee_id: string;
  due_on: string;
  done_at: string | null;
  done_by: string | null;
  days_late: number;
  bucket: Bucket;
};
export const TASK_SELECT = "id, site_id, title, assignee_id, due_on, done_at, done_by, days_late, bucket";

const text = (v: unknown, max: number): string | null => {
  const s = typeof v === "string" ? v.trim() : "";
  return s.length >= 1 && s.length <= max ? s : null;
};
export const taskTitle = (v: unknown) => text(v, 200);
export const commentBody = (v: unknown) => text(v, 1000);

/** A real calendar date as a date input sends it; null for anything else. */
export function dueDate(v: unknown): string | null {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v) ? v : null;
}

/** Open tasks by list, the oldest due date first. */
export function openByBucket(rows: readonly TaskRow[]): Record<Exclude<Bucket, "done">, TaskRow[]> {
  const sorted = [...rows].sort((a, b) => a.due_on.localeCompare(b.due_on) || a.title.localeCompare(b.title));
  return {
    overdue: sorted.filter((r) => r.bucket === "overdue"),
    due_today: sorted.filter((r) => r.bucket === "due_today"),
    upcoming: sorted.filter((r) => r.bucket === "upcoming")
  };
}

/** The people who can be given a task at a site: the owner, and whoever is assigned to it now. */
export function assignable<M extends { user_id: string; role: string }>(members: readonly M[], assigned: readonly { user_id: string }[]): M[] {
  const onSite = new Set(assigned.map((a) => a.user_id));
  return members.filter((m) => m.role === "owner" || onSite.has(m.user_id));
}

export function taskErrorCode(sqlstate: string | undefined) {
  if (sqlstate === "42501") return "task_forbidden" as const;
  if (sqlstate === "PS411") return "task_off" as const;
  if (sqlstate === "22023" || sqlstate === "23514") return "task_input" as const;
  if (sqlstate === "55000") return "task_archived" as const;
  return "generic" as const;
}
