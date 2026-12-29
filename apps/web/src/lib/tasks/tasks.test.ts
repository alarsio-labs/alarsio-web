import { describe, expect, it } from "vitest";
import { messageFor } from "@/lib/messages";
import { assignable, commentBody, dueDate, openByBucket, taskErrorCode, taskTitle, type TaskRow } from "./tasks";

const row = (id: string, bucket: TaskRow["bucket"], due_on: string): TaskRow => ({
  id,
  site_id: "s",
  title: id,
  assignee_id: "u",
  due_on,
  done_at: null,
  done_by: null,
  days_late: 0,
  bucket
});

describe("team tasks (#481)", () => {
  it("trims a title and a comment and refuses an empty or too long one", () => {
    expect(taskTitle("  Fix the gate ")).toBe("Fix the gate");
    expect(taskTitle("   ")).toBeNull();
    expect(taskTitle("x".repeat(201))).toBeNull();
    expect(commentBody("x".repeat(1000))).toHaveLength(1000);
    expect(commentBody(null)).toBeNull();
  });

  it("takes only a real date", () => {
    expect(dueDate("2026-02-28")).toBe("2026-02-28");
    expect(dueDate("2026-02-30")).toBeNull();
    expect(dueDate("28/02/2026")).toBeNull();
  });

  it("splits open tasks into lists, oldest due date first", () => {
    const got = openByBucket([row("b", "overdue", "2026-03-02"), row("a", "overdue", "2026-03-01"), row("c", "due_today", "2026-03-05"), row("d", "done", "2026-03-01")]);
    expect(got.overdue.map((r) => r.id)).toEqual(["a", "b"]);
    expect(got.due_today.map((r) => r.id)).toEqual(["c"]);
    expect(got.upcoming).toEqual([]);
  });

  it("offers the owner and those assigned to the site", () => {
    const members = [
      { user_id: "o", role: "owner" },
      { user_id: "s", role: "supervisor" },
      { user_id: "x", role: "accountant" }
    ];
    expect(assignable(members, [{ user_id: "s" }]).map((m) => m.user_id)).toEqual(["o", "s"]);
  });

  it("has its own message for each refusal", () => {
    for (const state of ["42501", "PS411", "22023", "55000"]) {
      expect(messageFor(taskErrorCode(state))).not.toBe(messageFor("generic"));
    }
    expect(taskErrorCode("XX000")).toBe("generic");
  });
});
