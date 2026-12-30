// What the owner data export reads (#76, ADR-026). One CSV per table, every
// column the client may read, in table order. Rows come from the owner's own
// RLS: this list decides the columns, never who may see a row.
//
// tables.test.ts compares this list with supabase/migrations, so a new table or
// column fails CI until it is added here or exempted with an ADR.

export type ExportTable = {
  table: string;
  // The heading it sits under on the export page, and one plain line on what it holds.
  group: string;
  about: string;
  // The column that holds the organisation: "id" on organizations itself,
  // null on profiles, which has no organisation and is readable only by its
  // own user.
  orgColumn: "org_id" | "id" | null;
  // First column is always id: the export pages by it.
  columns: readonly string[];
};

export const EXPORT_TABLES: readonly ExportTable[] = [
  // Identity & Access
  {
    table: "organizations",
    group: "Identity & Access",
    about: "Your organisation: its name, time zone and currency.",
    orgColumn: "id",
    columns: ["id", "name", "timezone", "currency", "created_by", "created_at"]
  },
  {
    table: "profiles",
    group: "Identity & Access",
    about: "Your own sign-in profile. Other people's profiles are private to them.",
    orgColumn: null,
    columns: ["id", "full_name", "created_at", "phone"]
  },
  {
    table: "memberships",
    group: "Identity & Access",
    about: "Who belongs to the organisation, their role, and whether amounts are hidden from them.",
    orgColumn: "org_id",
    columns: ["id", "org_id", "user_id", "role", "created_at", "hide_amounts"]
  },
  {
    table: "invites",
    group: "Identity & Access",
    about: "Invites to join: who was invited, the role, and whether it was accepted, revoked or expired.",
    orgColumn: "org_id",
    columns: ["id", "org_id", "email", "role", "expires_at", "created_by", "created_at", "accepted_at", "accepted_by", "revoked_at", "revoked_by"]
  },
  {
    table: "org_modules",
    group: "Identity & Access",
    about: "Which add-on modules you have switched on or off.",
    orgColumn: "org_id",
    columns: ["id", "org_id", "module", "enabled", "updated_at"]
  },
  // Sites
  {
    table: "sites",
    group: "Sites",
    about: "Your sites: address, map position, geofence radius and status.",
    orgColumn: "org_id",
    columns: [
      "id", "org_id", "name", "address", "latitude", "longitude", "geofence_radius_m", "status",
      "created_by", "created_at", "updated_at", "archived_at", "archived_by",
      "approval_status", "approved_by", "approved_at", "rejection_reason"
    ]
  },
  {
    table: "site_assignments",
    group: "Sites",
    about: "Which team member is assigned to which site, when, and the back-date limit set for them.",
    orgColumn: "org_id",
    columns: ["id", "org_id", "site_id", "user_id", "assigned_by", "assigned_at", "unassigned_at", "unassigned_by", "backdate_limit_days"]
  },
  // Workforce
  {
    table: "contractor_payments",
    group: "Workforce",
    about: "Which cash book entry paid which labour contractor.",
    orgColumn: "org_id",
    columns: ["id", "org_id", "site_id", "contractor_id", "recorded_by", "created_at"]
  },
  {
    table: "labour_contractors",
    group: "Workforce",
    about: "Labour contractors who bring a gang of workers.",
    orgColumn: "org_id",
    columns: ["id", "org_id", "name", "phone", "created_by", "created_at"]
  },
  {
    table: "workers",
    group: "Workforce",
    about: "Your workers: code, name, father's name, phone, trade and pay type.",
    orgColumn: "org_id",
    columns: [
      "id", "org_id", "code", "full_name", "phone", "trade", "pay_type", "status",
      "created_by", "created_at", "updated_at", "anonymized_at", "contractor_id", "father_name"
    ]
  },
  {
    table: "worker_site_assignments",
    group: "Workforce",
    about: "Which worker was put on which site, and when.",
    orgColumn: "org_id",
    columns: ["id", "org_id", "worker_id", "site_id", "assigned_by", "assigned_at", "unassigned_at", "unassigned_by"]
  },
  {
    table: "worker_wage_rates",
    group: "Workforce",
    about: "Each worker's daily or hourly rate, and the date it starts.",
    orgColumn: "org_id",
    columns: ["id", "org_id", "worker_id", "rate", "effective_from", "created_by", "created_at"]
  },
  {
    table: "worker_documents",
    group: "Workforce",
    about: "Which worker documents are kept (records only, not the photos). Owner only.",
    orgColumn: "org_id",
    columns: ["id", "org_id", "worker_id", "kind", "last4", "storage_path", "size_bytes", "content_type", "consent_attested", "uploaded_by", "created_at"]
  },
  {
    table: "worker_document_views",
    group: "Workforce",
    about: "Who opened or deleted a worker document, and when. Owner only.",
    orgColumn: "org_id",
    columns: ["id", "org_id", "worker_id", "document_id", "action", "viewed_by", "viewed_at"]
  },
  // Attendance & Site Presence
  {
    table: "site_visits",
    group: "Attendance",
    about: "Supervisor check-in and check-out at a site, with the distance from the site boundary.",
    orgColumn: "org_id",
    columns: [
      "id", "org_id", "site_id", "user_id",
      "check_in_at", "check_in_lat", "check_in_lng", "check_in_distance_m", "check_in_outside_geofence", "check_in_reason",
      "check_out_at", "check_out_lat", "check_out_lng", "check_out_distance_m", "check_out_outside_geofence", "check_out_reason",
      "created_at", "updated_at"
    ]
  },
  {
    table: "attendance_days",
    group: "Attendance",
    about: "One record for each site and day: who recorded it, and whether it was approved.",
    orgColumn: "org_id",
    columns: [
      "id", "org_id", "site_id", "attendance_date", "recorded_by", "status",
      "reviewed_by", "reviewed_at", "review_reason", "created_at"
    ]
  },
  {
    table: "attendance_entries",
    group: "Attendance",
    about: "Each worker's mark for a day, with overtime hours.",
    orgColumn: "org_id",
    columns: [
      "id", "org_id", "site_id", "attendance_date", "worker_id", "status", "overtime_hours", "note",
      "recorded_by", "created_at", "updated_at", "contractor_id"
    ]
  },
  {
    table: "attendance_corrections",
    group: "Attendance",
    about: "Changes proposed to a marked day, with the reason and the review.",
    orgColumn: "org_id",
    columns: [
      "id", "org_id", "site_id", "attendance_date", "worker_id",
      "old_status", "old_overtime_hours", "old_note", "new_status", "new_overtime_hours", "new_note",
      "reason", "proposed_by", "created_at", "review_status", "reviewed_by", "reviewed_at", "review_reason"
    ]
  },
  // Daily Reporting
  {
    table: "daily_reports",
    group: "Daily reports",
    about: "The daily site report: work done, blockers, safety and the plan for the next day.",
    orgColumn: "org_id",
    columns: [
      "id", "org_id", "site_id", "report_date", "author_id", "status", "headcount", "work_done", "blockers",
      "serious_blocker", "safety_incident", "next_day_plan", "edit_reason", "submitted_at", "submitted_by",
      "reviewed_at", "reviewed_by", "review_note", "created_at", "updated_at", "work_quantities"
    ]
  },
  {
    table: "daily_report_revisions",
    group: "Daily reports",
    about: "Earlier versions of a report, and the reason when it was sent back.",
    orgColumn: "org_id",
    columns: [
      "id", "org_id", "site_id", "report_id", "revision_no", "headcount", "work_done", "blockers",
      "serious_blocker", "safety_incident", "next_day_plan", "reason", "edited_by", "edited_at",
      "sent_back_reason", "sent_back_by", "sent_back_at", "work_quantities"
    ]
  },
  {
    table: "site_work_items",
    group: "Daily reports",
    about: "Work targets per site. The quantities done are on each daily report.",
    orgColumn: "org_id",
    columns: ["id", "org_id", "site_id", "name", "unit", "target_quantity", "start_date", "end_date", "closed", "created_by", "created_at"]
  },
  {
    table: "report_photos",
    group: "Daily reports",
    about: "Photos attached to reports. The file names only, not the pictures.",
    orgColumn: "org_id",
    columns: ["id", "org_id", "site_id", "report_id", "storage_path", "caption", "size_bytes", "content_type", "uploaded_by", "created_at"]
  },
  // Materials & Inventory
  {
    table: "materials",
    group: "Materials",
    about: "The materials tracked at each site, with the unit and the low-stock level.",
    orgColumn: "org_id",
    columns: ["id", "org_id", "site_id", "name", "unit", "low_stock_threshold", "created_by", "created_at", "updated_at", "parent_id"]
  },
  {
    table: "material_transactions",
    group: "Materials",
    about: "Every receipt, use or adjustment of a material, one row each.",
    orgColumn: "org_id",
    columns: ["id", "org_id", "site_id", "material_id", "kind", "quantity", "reason", "occurred_on", "recorded_by", "created_at"]
  },
  {
    table: "material_requests",
    group: "Materials",
    about: "What supervisors asked for, and whether the owner or a project manager approved it, marked it sent or declined it. Approving moves no stock.",
    orgColumn: "org_id",
    columns: ["id", "org_id", "site_id", "material_id", "quantity", "note", "status", "requested_by", "requested_at", "reviewed_by", "reviewed_at", "reason", "needed_by"]
  },
  {
    table: "material_request_photos",
    group: "Materials",
    about: "The photo sent with a material request.",
    orgColumn: "org_id",
    columns: ["id", "org_id", "site_id", "request_id", "storage_path", "size_bytes", "content_type", "uploaded_by", "created_at"]
  },
  {
    table: "material_request_receipts",
    group: "Materials",
    about: "Which receipt brought the material a request asked for.",
    orgColumn: "org_id",
    columns: ["id", "org_id", "site_id", "request_id", "transaction_id", "linked_by", "linked_at"]
  },
  {
    table: "material_vouchers",
    group: "Materials",
    about: "Material sent to another site or returned to a party. A cancellation is its own row.",
    orgColumn: "org_id",
    columns: ["id", "org_id", "site_id", "material_id", "voucher_no", "quantity", "to_site_id", "to_material_id", "party_id", "note", "occurred_on", "reverses_id", "out_transaction_id", "in_transaction_id", "recorded_by", "created_at"]
  },
  // Store (ADR-092, #479)
  {
    table: "store_items",
    group: "Store",
    about: "Tools and small machinery a site's store holds, with the minimum quantity.",
    orgColumn: "org_id",
    columns: ["id", "org_id", "site_id", "name", "min_quantity", "created_by", "created_at"]
  },
  {
    table: "store_movements",
    group: "Store",
    about: "Every addition, issue, return and correction of store items. Stock is worked out from these.",
    orgColumn: "org_id",
    columns: ["id", "org_id", "site_id", "item_id", "kind", "quantity", "worker_id", "holder_name", "due_on", "issue_id", "condition", "note", "occurred_on", "recorded_by", "created_at"]
  },
  // Subcontractors (ADR-092, #478)
  {
    table: "subcontractors",
    group: "Subcontractors",
    about: "Subcontractors: name, phone and the kinds of work they do.",
    orgColumn: "org_id",
    columns: ["id", "org_id", "name", "phone", "work_types", "created_by", "created_at"]
  },
  {
    table: "work_orders",
    group: "Subcontractors",
    about: "Work given to a subcontractor at a site: type, quantity and unit.",
    orgColumn: "org_id",
    columns: ["id", "org_id", "site_id", "subcontractor_id", "work_type", "quantity", "unit", "created_by", "created_at"]
  },
  {
    table: "work_order_rates",
    group: "Subcontractors",
    about: "The rate of each work order, in paise per unit (100 paise = ₹1).",
    orgColumn: "org_id",
    columns: ["id", "org_id", "site_id", "rate_paise", "created_at"]
  },
  {
    table: "work_entries",
    group: "Subcontractors",
    about: "Work done against a work order, and the entries that cancel a mistake.",
    orgColumn: "org_id",
    columns: ["id", "org_id", "site_id", "work_order_id", "entry_date", "quantity", "note", "reverses_id", "recorded_by", "created_at"]
  },
  {
    table: "subcontractor_payments",
    group: "Subcontractors",
    about: "Which cash book entry paid which subcontractor.",
    orgColumn: "org_id",
    columns: ["id", "org_id", "site_id", "subcontractor_id", "recorded_by", "created_at"]
  },
  {
    table: "work_entry_photos",
    group: "Subcontractors",
    about: "Photos of work done.",
    orgColumn: "org_id",
    columns: ["id", "org_id", "site_id", "entry_id", "storage_path", "size_bytes", "content_type", "uploaded_by", "created_at"]
  },
  // Vehicles and fuel (ADR-092, #480)
  {
    table: "vehicles",
    group: "Vehicles and fuel",
    about: "Vehicles and machines at a site: own or rented.",
    orgColumn: "org_id",
    columns: ["id", "org_id", "site_id", "name", "number", "ownership", "rate_unit", "meter", "party_id", "created_by", "created_at"]
  },
  {
    table: "vehicle_rates",
    group: "Vehicles and fuel",
    about: "What a rented vehicle costs for a day or an hour, in paise (100 paise = ₹1).",
    orgColumn: "org_id",
    columns: ["id", "org_id", "site_id", "rate_paise", "created_at"]
  },
  {
    table: "vehicle_days",
    group: "Vehicles and fuel",
    about: "Days or hours each vehicle worked, and the rows that cancel a mistake.",
    orgColumn: "org_id",
    columns: ["id", "org_id", "site_id", "vehicle_id", "work_date", "quantity", "meter_reading", "note", "reverses_id", "recorded_by", "created_at"]
  },
  {
    table: "fuel_movements",
    group: "Vehicles and fuel",
    about: "Fuel bought and fuel issued, in litres.",
    orgColumn: "org_id",
    columns: ["id", "org_id", "site_id", "kind", "entry_date", "litres", "vehicle_id", "party_id", "note", "reverses_id", "recorded_by", "created_at"]
  },
  // Team tasks (ADR-092, #481)
  {
    table: "tasks",
    group: "Team tasks",
    about: "Tasks given to people at a site, and when each was marked done.",
    orgColumn: "org_id",
    columns: ["id", "org_id", "site_id", "title", "assignee_id", "due_on", "created_by", "created_at", "done_at", "done_by"]
  },
  {
    table: "task_comments",
    group: "Team tasks",
    about: "Comments on tasks.",
    orgColumn: "org_id",
    columns: ["id", "org_id", "site_id", "task_id", "body", "author_id", "created_at"]
  },
  {
    table: "task_photos",
    group: "Team tasks",
    about: "Photos attached to tasks.",
    orgColumn: "org_id",
    columns: ["id", "org_id", "site_id", "task_id", "storage_path", "size_bytes", "content_type", "uploaded_by", "created_at"]
  },
  // Company invoices with GST (ADR-094, #482)
  {
    table: "client_invoices",
    group: "Company invoice",
    about: "Invoices and credit notes to clients, drafts included.",
    orgColumn: "org_id",
    columns: ["id", "org_id", "site_id", "kind", "corrects_id", "status", "fy", "seq", "number", "invoice_date", "seller_name", "seller_address", "seller_gstin", "seller_state", "client_name", "client_address", "client_gstin", "client_state", "supply_state", "gst_rate_bp", "taxable_paise", "cgst_paise", "sgst_paise", "igst_paise", "round_off_paise", "total_paise", "created_by", "created_at", "issued_by", "issued_at"]
  },
  {
    table: "client_invoice_lines",
    group: "Company invoice",
    about: "The lines of each invoice and credit note.",
    orgColumn: "org_id",
    columns: ["id", "org_id", "invoice_id", "position", "description", "sac", "quantity", "unit", "rate_paise", "amount_paise"]
  },
  // Worker advances (ADR-054)
  {
    table: "worker_advances",
    group: "Worker advances",
    about: "Money paid to a worker before pay day. Amounts are in paise (100 paise = ₹1).",
    orgColumn: "org_id",
    columns: ["id", "org_id", "site_id", "worker_id", "paid_on", "amount_paise", "note", "reverses_id", "recorded_by", "created_at", "contractor_id"]
  },
  // Site cash book (ADR-058)
  {
    table: "cash_entries",
    group: "Cash book",
    about: "Cash in and out of each site's cash box. Amounts are in paise (100 paise = ₹1).",
    orgColumn: "org_id",
    columns: ["id", "org_id", "site_id", "entry_date", "category", "amount_paise", "note", "reverses_id", "recorded_by", "created_at", "source", "head", "quantity", "rate_paise"]
  },
  {
    table: "expense_heads",
    group: "Cash book",
    about: "The expense heads you added to the default list.",
    orgColumn: "org_id",
    columns: ["id", "org_id", "name", "created_by", "created_at"]
  },
  // Party ledger (ADR-085)
  {
    table: "parties",
    group: "Party ledger",
    about: "The suppliers and other parties you owe money to.",
    orgColumn: "org_id",
    columns: ["id", "org_id", "name", "created_by", "created_at"]
  },
  {
    table: "party_entries",
    group: "Party ledger",
    about: "Bills from each party and the payments made to them. Amounts are in paise (100 paise = ₹1).",
    orgColumn: "org_id",
    columns: ["id", "org_id", "site_id", "party_id", "entry_date", "kind", "amount_paise", "note", "reverses_id", "recorded_by", "created_at"]
  },
  {
    table: "payment_requests",
    group: "Party ledger",
    about: "Payments a supervisor asked the office to make, and what was answered. Amounts are in paise (100 paise = ₹1).",
    orgColumn: "org_id",
    columns: ["id", "org_id", "site_id", "party_id", "amount_paise", "note", "status", "requested_by", "requested_at", "reviewed_by", "reviewed_at", "reason", "cash_entry_id", "party_entry_id", "undone_by", "undone_at"]
  },
  {
    table: "money_photos",
    group: "Party ledger",
    about: "Photos attached to bills, payment requests and expenses. The file names only, not the pictures.",
    orgColumn: "org_id",
    columns: ["id", "org_id", "site_id", "bill_id", "request_id", "storage_path", "size_bytes", "content_type", "uploaded_by", "created_at", "cash_entry_id"]
  },
  // Wage Summaries
  {
    table: "wage_periods",
    group: "Wages",
    about: "The wage periods, and whether each is open or locked.",
    orgColumn: "org_id",
    columns: [
      "id", "org_id", "period_type", "start_date", "end_date", "status", "calculated_at",
      "locked_at", "locked_by", "created_by", "created_at"
    ]
  },
  {
    table: "wage_lines",
    group: "Wages",
    about: "Each worker's pay for a period: days, overtime and amounts.",
    orgColumn: "org_id",
    columns: [
      "id", "org_id", "period_id", "worker_id", "pay_type", "payable_days", "overtime_hours", "rate_from", "rate_to",
      "pay_amount", "overtime_amount", "no_rate_days", "calculated_at"
    ]
  },
  {
    table: "wage_line_days",
    group: "Wages",
    about: "The day-by-day working behind each wage line.",
    orgColumn: "org_id",
    columns: [
      "id", "org_id", "period_id", "worker_id", "site_id", "work_date", "status", "overtime_hours", "payable_days",
      "rate", "day_amount", "overtime_amount", "payable_overtime_hours"
    ]
  },
  {
    table: "wage_adjustments",
    group: "Wages",
    about: "Additions or deductions on a wage period, with the reason.",
    orgColumn: "org_id",
    columns: ["id", "org_id", "period_id", "worker_id", "amount", "reason", "created_by", "created_at"]
  },
  {
    table: "wage_period_reopens",
    group: "Wages",
    about: "A record of each time a locked wage period was reopened.",
    orgColumn: "org_id",
    columns: ["id", "org_id", "period_id", "reopened_by", "reopened_at", "reason", "locked_at", "locked_by"]
  },
  // Audit, Retention & Guards (owner-only read policy, ADR-012)
  {
    table: "audit_log",
    group: "Audit",
    about: "The change history: who changed which record, when, and how.",
    orgColumn: "org_id",
    columns: ["id", "table_name", "row_id", "operation", "actor_id", "org_id", "occurred_at"]
  },
  {
    table: "edit_reviews",
    group: "Audit",
    about: "Which edits the owner marked Checked, who did and when. audit_id is the id in audit_log.",
    orgColumn: "org_id",
    columns: ["id", "org_id", "audit_id", "checked_by", "checked_at"]
  }
];

// Columns withheld from the ZIP, including secrets the client cannot select.
export const WITHHELD_COLUMNS: Readonly<Record<string, readonly string[]>> = {
  audit_log: ["old_data", "new_data"],
  workers: ["consent_attested", "consent_recorded_at", "consent_recorded_by"],
  invites: ["token_hash"],
  // Device tokens (ADR-075): a secret of the phone, no use outside it.
  profiles: ["push_tokens"]
};

// Closed to every client role (ADR-012): RLS on, no policies, no grants.
// staff_members (ADR-052) is closed the same way, and holds no organisation's data.
export const EXPORT_EXEMPT: readonly string[] = ["purge_log", "rate_limit_counters", "staff_members", "tenant_closures"];
