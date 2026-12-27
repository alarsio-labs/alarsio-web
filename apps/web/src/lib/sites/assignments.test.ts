import { describe, expect, it } from "vitest";
import {
  BACKDATE_CHOICES,
  HISTORY_LIMIT,
  assignmentErrorCode,
  backdateErrorCode,
  backdateLabel,
  cleanBackdateLimit,
  eligibleMembers,
  memberLabel,
  splitAssignments,
  toAssignmentRecord,
  toMemberName,
  toPendingInvite,
  utcDate,
  type AssignmentRecord,
  type MemberName
} from "./assignments";

const U1 = "00000000-0000-4000-8000-000000000001";
const U2 = "00000000-0000-4000-8000-000000000002";
const U3 = "00000000-0000-4000-8000-000000000003";
const U4 = "00000000-0000-4000-8000-000000000004";
const A1 = "a0000000-0000-4000-8000-000000000001";
const A2 = "a0000000-0000-4000-8000-000000000002";
const A3 = "a0000000-0000-4000-8000-000000000003";

const member = (over: Partial<MemberName> = {}): MemberName => ({
  user_id: U1,
  full_name: "Asha Rao",
  role: "supervisor",
  ...over
});

const row = (over: Partial<AssignmentRecord> = {}): AssignmentRecord => ({
  id: A1,
  user_id: U1,
  assigned_by: U3,
  assigned_at: "2026-10-01T09:00:00+00:00",
  unassigned_at: null,
  unassigned_by: null,
  backdate_limit_days: null,
  ...over
});

describe("toMemberName", () => {
  it("accepts a member, with or without a name", () => {
    expect(toMemberName({ user_id: U1, full_name: "Asha Rao", role: "supervisor" })).toEqual(member());
    expect(toMemberName({ user_id: U1, full_name: null, role: "accountant" })).toEqual(
      member({ full_name: null, role: "accountant" })
    );
  });

  it("refuses anything that is not a member row", () => {
    for (const bad of [
      null,
      undefined,
      "x",
      7,
      {},
      { user_id: "nope", full_name: "A", role: "supervisor" },
      { user_id: U1, full_name: 5, role: "supervisor" },
      { user_id: U1, full_name: "A", role: "admin" },
      { user_id: U1, full_name: "A" }
    ]) {
      expect(toMemberName(bad), JSON.stringify(bad)).toBeNull();
    }
  });
});

describe("toAssignmentRecord", () => {
  it("accepts an open and a closed assignment", () => {
    expect(toAssignmentRecord(row())).toEqual(row());
    const closed = row({ unassigned_at: "2026-10-05T09:00:00+00:00", unassigned_by: U4 });
    expect(toAssignmentRecord(closed)).toEqual(closed);
  });

  it("keeps the back-date limit, and refuses one that is negative, fractional or not a number", () => {
    expect(toAssignmentRecord(row({ backdate_limit_days: 0 }))?.backdate_limit_days).toBe(0);
    expect(toAssignmentRecord(row({ backdate_limit_days: 7 }))?.backdate_limit_days).toBe(7);
    expect(toAssignmentRecord(row())?.backdate_limit_days).toBeNull();
    for (const bad of [-1, 1.5, "3", undefined]) {
      expect(toAssignmentRecord({ ...row(), backdate_limit_days: bad }), String(bad)).toBeNull();
    }
  });

  it("refuses a malformed row, and one that is half closed", () => {
    for (const bad of [
      null,
      "x",
      {},
      { ...row(), id: "nope" },
      { ...row(), user_id: 3 },
      { ...row(), assigned_at: null },
      { ...row(), unassigned_at: "2026-10-05T09:00:00+00:00", unassigned_by: null },
      { ...row(), unassigned_at: null, unassigned_by: U4 }
    ]) {
      expect(toAssignmentRecord(bad), JSON.stringify(bad)).toBeNull();
    }
  });
});

describe("splitAssignments", () => {
  it("puts open rows first-assigned last, and closed rows most recently removed first", () => {
    const open1 = row({ id: A1, assigned_at: "2026-10-01T09:00:00+00:00" });
    const open2 = row({ id: A2, user_id: U2, assigned_at: "2026-10-03T09:00:00+00:00" });
    const old = row({ id: A3, unassigned_at: "2026-10-02T09:00:00+00:00", unassigned_by: U4 });
    const newer = row({
      id: "a0000000-0000-4000-8000-000000000004",
      unassigned_at: "2026-10-04T09:00:00+00:00",
      unassigned_by: U4
    });

    const { open, closed } = splitAssignments([old, open1, newer, open2]);

    expect(open.map((r) => r.id)).toEqual([A2, A1]);
    expect(closed.map((r) => r.id)).toEqual([newer.id, A3]);
  });

  it("returns two empty lists for no rows", () => {
    expect(splitAssignments([])).toEqual({ open: [], closed: [] });
  });
});

describe("memberLabel", () => {
  const members = [member(), member({ user_id: U2, full_name: null })];

  it("names a member, and says so when there is no name or no such member", () => {
    expect(memberLabel(members, U1)).toBe("Asha Rao");
    expect(memberLabel(members, U2)).toBe("Unnamed member");
    expect(memberLabel(members, U4)).toBe("Unknown member");
    expect(memberLabel([], U1)).toBe("Unknown member");
  });

  it("treats a blank name as no name", () => {
    expect(memberLabel([member({ full_name: "   " })], U1)).toBe("Unnamed member");
  });
});

describe("eligibleMembers", () => {
  it("offers every role but the owner, and not one who already has an open assignment here", () => {
    const members = [
      member({ user_id: U1 }),
      member({ user_id: U2, role: "owner" }),
      member({ user_id: U3, role: "accountant" }),
      member({ user_id: U4, role: "project_manager" }),
      member({ user_id: "00000000-0000-4000-8000-000000000005" })
    ];
    const open = [row({ user_id: U1 })];

    expect(eligibleMembers(members, open).map((m) => m.user_id)).toEqual([
      U3,
      U4,
      "00000000-0000-4000-8000-000000000005"
    ]);
  });

  it("keeps the order the database gave", () => {
    const a = member({ user_id: U2, full_name: "Zed" });
    const b = member({ user_id: U1, full_name: "Amy" });
    expect(eligibleMembers([a, b], [])).toEqual([a, b]);
  });

  it("is empty when there are no members", () => {
    expect(eligibleMembers([], [])).toEqual([]);
  });
});

describe("assignmentErrorCode", () => {
  it("maps only the answers a manager can act on", () => {
    expect(assignmentErrorCode("42501")).toBe("assign_forbidden");
    expect(assignmentErrorCode("23505")).toBe("assign_exists");
    expect(assignmentErrorCode("55000")).toBe("assign_archived");
    expect(assignmentErrorCode("23503")).toBe("assign_member");
  });

  it("gives the generic message for anything else", () => {
    for (const code of ["XX000", "28000", "", undefined]) {
      expect(assignmentErrorCode(code), String(code)).toBe("generic");
    }
  });
});

describe("utcDate", () => {
  it("shows the UTC calendar date", () => {
    expect(utcDate("2026-10-27T10:00:00.123456+00:00")).toBe("2026-10-27");
    expect(utcDate("2026-10-27T23:30:00-05:00")).toBe("2026-10-28");
  });

  it("does not invent a date", () => {
    expect(utcDate("not a date")).toBe("an unknown date");
    expect(utcDate("")).toBe("an unknown date");
  });
});

describe("HISTORY_LIMIT", () => {
  it("is 200", () => {
    expect(HISTORY_LIMIT).toBe(200);
  });
});

describe("the back-date limit", () => {
  it("says it in plain words", () => {
    expect(backdateLabel(null)).toBe("No limit");
    expect(backdateLabel(0)).toBe("Today only");
    expect(backdateLabel(1)).toBe("Up to 1 day back");
    expect(backdateLabel(7)).toBe("Up to 7 days back");
    expect(BACKDATE_CHOICES[0]).toBe(0);
  });

  it("reads a form value: empty is no limit, whole days are that limit, the rest is refused", () => {
    expect(cleanBackdateLimit("")).toEqual({ ok: true, days: null });
    expect(cleanBackdateLimit("0")).toEqual({ ok: true, days: 0 });
    expect(cleanBackdateLimit("30")).toEqual({ ok: true, days: 30 });
    for (const bad of ["-1", "1.5", "abc", "1000", " 3", null, 3, undefined]) {
      expect(cleanBackdateLimit(bad), String(bad)).toEqual({ ok: false });
    }
  });

  it("maps only the answers an owner can act on", () => {
    expect(backdateErrorCode("42501")).toBe("backdate_forbidden");
    expect(backdateErrorCode("22023")).toBe("backdate_value");
    expect(backdateErrorCode("P0002")).toBe("backdate_person");
    expect(backdateErrorCode("XX000")).toBe("generic");
    expect(backdateErrorCode(undefined)).toBe("generic");
  });
});

describe("toPendingInvite", () => {
  it("accepts a row from org_pending_invites and refuses anything else", () => {
    const row = { email: "new@test.local", role: "supervisor", expired: false };
    expect(toPendingInvite(row)).toEqual(row);
    for (const bad of [null, "x", {}, { ...row, expired: "no" }, { ...row, email: 7 }]) {
      expect(toPendingInvite(bad)).toBeNull();
    }
  });
});
