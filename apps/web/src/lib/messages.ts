// Fixed messages for ?error= codes. Codes come from our own redirects; any
// unknown code shows the generic message, so a crafted URL cannot put text
// on the page.
const MESSAGES = {
  invalid_credentials: "Email or password is wrong.",
  email_not_confirmed: "Confirm your email first. Check your inbox for the link.",
  weak_password: "Use a password of at least 12 characters.",
  password_mismatch: "The two passwords do not match.",
  update_password_failed: "Could not set the new password. Try a different one, or request a new link.",
  other_sessions_active: "Your password was changed. We could not confirm sign-out on other devices.",
  sign_out_failed: "Could not confirm sign-out on all devices. Try again.",
  google_failed: "Google sign-in did not finish. Try again, or use your email and password.",
  google_cancelled: "Google sign-in was cancelled.",
  terms_required: "Tick the box to agree to the Terms and Privacy Policy.",
  missing_fields: "Fill in every field.",
  sign_up_failed: "Could not create the account. Try again, or sign in if you already have one.",
  link_invalid: "That link is invalid or has expired. Request a new one.",
  resend_rate: "We sent an email very recently. Wait a minute, then ask again.",
  email_failed: "We could not send the email. Try again in a few minutes. If it keeps failing, write to us from the Contact page.",
  password_rejected: "That password is not accepted. Choose a longer or less common one.",
  org_name: "Enter an organisation name of 1 to 120 characters.",
  org_failed: "Could not create the organisation. Try again.",
  review_forbidden: "You cannot review this report.",
  review_note_long: "Keep the review note to 1000 characters or fewer.",
  send_back_forbidden: "You cannot send this report back.",
  send_back_reason: "Enter a reason of 1 to 1000 characters to send the report back.",
  report_final: "This report is already reviewed, so it cannot be sent back.",
  attendance_forbidden: "You cannot review this attendance record.",
  attendance_reason_required: "Enter a reason of 1 to 500 characters to reject.",
  attendance_reason_long: "Keep the reason to 500 characters or fewer.",
  attendance_day_final: "This day is already approved, so it cannot be rejected. A supervisor can propose a correction.",
  attendance_correction_stale:
    "This correction cannot be decided now: it was already decided the other way, or the entry changed after it was proposed. Reload the page, and reject the correction if the entry changed.",
  export_rate_limited: "You can export 5 times an hour. Try again later.",
  export_failed: "The export could not be made, and nothing was downloaded. Try again.",
  material_name: "Enter a material name of 1 to 120 characters.",
  material_unit: "Choose a unit from the list.",
  material_threshold: "Enter the low-stock level as a number of 0 or more, with up to 3 decimals, or leave it blank for no alert.",
  material_exists: "This site already has a material with that name.",
  material_forbidden: "Only an owner or project manager can change materials.",
  material_not_found: "That material was not found, or you cannot change it.",
  wage_forbidden: "Only an owner or accountant can do that, and only an owner can reopen a locked period.",
  wage_period_invalid: "Choose week or month and a valid start date.",
  wage_overlap: "That period overlaps another period of this organisation. A day can be paid only once.",
  wage_state: "The period is locked, has not ended yet, or a worker has payable days with no rate. Add the rate, or wait until the period is over, then try again.",
  wage_reason: "Give a reason of 1 to 500 characters.",
  wage_amount: "Enter a non-zero amount of at most 10,00,000 rupees, with up to 2 decimals. Use a minus sign to recover money.",
  wage_no_line: "That worker has no line in this period. Calculate first, and use a worker with attendance in the period.",
  wage_not_found: "That wage period was not found, or you cannot see it.",
  site_name: "Enter a site name of 1 to 120 characters.",
  site_address: "Enter an address of 1 to 500 characters.",
  site_latitude: "Enter the latitude as a decimal from 6 to 38, for example 18.5204. Latitude and longitude may be swapped.",
  site_longitude: "Enter the longitude as a decimal from 68 to 98, for example 73.8567. Latitude and longitude may be swapped.",
  site_radius: "Enter the geofence radius as a whole number of metres from 50 to 2000.",
  site_status: "Choose planned, active, paused or completed. A site is archived with the Archive button.",
  site_exists: "A site with that name already exists in this organisation. Archived sites keep their names.",
  site_forbidden: "Only an owner or project manager can change sites.",
  site_not_allowed: "You are not allowed to change this site. It may be archived.",
  site_review_forbidden: "Only an owner can approve or reject a site.",
  site_review_reason: "Say why you are rejecting this site, in 1 to 1000 characters.",
  site_review_final: "This site cannot be decided now. It may be approved already, or archived.",
  request_forbidden: "You cannot decide this request. Only the owner, or a project manager on this site, can.",
  request_reason: "Say why you are rejecting this request, in 1 to 1000 characters.",
  request_final: "This request is already decided, so it cannot be changed. Ask the supervisor to send a new one.",
  assign_exists: "That person is already assigned to this site.",
  assign_archived: "This site is archived, so nobody can be assigned to it.",
  assign_member: "That person is not a member of this organisation.",
  assign_not_allowed: "That assignment could not be changed. It may already be removed, or the site may be archived.",
  worker_invalid: "Check the worker: code (up to 40 characters), name (up to 120), trade (up to 60) and phone are required, pay type is daily or hourly, and the phone looks like 98765 43210.",
  worker_consent: "Confirm the worker has agreed to the collection of their name and phone number.",
  worker_code_taken: "Another worker in this organisation already has that code.",
  not_permitted: "You are not allowed to do that.",
  revoke_failed: "Could not revoke the invite. It may already be used or expired. Reload the page and try again.",
  role_change_failed: "Could not change the role. Reload the page and try again.",
  member_remove_failed: "Could not remove the member. Reload the page and try again.",
  last_owner:"An organisation needs at least one owner. Make someone else an owner first.",
  members_failed:"Could not load the members. Reload the page.",
  invites_failed: "Could not load the invites. Reload the page.",
  rate_invalid: "Enter a rate above ₹0 and at most ₹1,00,000, with up to two decimals.",
  rate_date: "The start date must be within the last 60 days or the next 12 months.",
  pay_type_locked: "This worker already has a wage rate, so the pay type cannot change. Add them under a new code to change it.",
  rate_same_day: "This worker already has a rate starting that day. Pick another date.",
  assign_duplicate: "This worker is already on that site.",
  assign_blocked: "That site is archived, or the worker is inactive.",
  advance_amount: "Enter an amount above ₹0 and at most ₹10,00,000, with up to two decimals.",
  advance_date: "Enter a real date that is not in the future.",
  advance_note: "Keep the note to 500 characters or fewer.",
  advance_worker: "Choose a worker.",
  advance_forbidden: "You cannot record or cancel advances here, or that worker was not found.",
  advance_rule: "That worker was not on this site that day, or this advance cannot be cancelled.",
  advance_exists: "That advance was already recorded differently, or already cancelled. Reload the page and check.",
  work_name: "Give the work a name of 1 to 120 characters.",
  work_unit: "Give a unit of 1 to 20 characters.",
  work_target: "The target must be a number above 0, with up to 3 decimals.",
  work_dates: "Enter a start date and an end date on or after it.",
  work_forbidden: "You cannot change work targets on this site.",
  generic: "Something went wrong. Try again."
} as const;

const NOTICES = {
  worker_added: "Worker added.",
  worker_saved: "Changes saved.",
  rate_added: "Rate added. Earlier rates are kept.",
  assigned: "Assigned to the site.",
  unassigned: "Removed from the site. The history is kept.",
  anonymized: "Personal details removed. Attendance and wage history are kept."
} as const;

export function noticeFor(code: unknown): string | null {
  if (typeof code !== "string" || !Object.hasOwn(NOTICES, code)) return null;
  return NOTICES[code as keyof typeof NOTICES];
}

export type MessageCode = keyof typeof MESSAGES;

export function messageFor(code: unknown): string | null {
  if (typeof code !== "string" || code.length === 0) return null;
  return Object.hasOwn(MESSAGES, code) ? MESSAGES[code as MessageCode] : MESSAGES.generic;
}
