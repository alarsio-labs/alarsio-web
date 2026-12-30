# Security review checklist

Run `/security-review` in Claude Code first. Then walk this list yourself — the
automated pass finds the obvious, this finds the rest.

**Mandatory on any PR touching:** auth, RLS, roles, worker data, wages, file
upload, or anything a supervisor can reach.

## Always

- [ ] **RLS is enabled** on every new table *and* every new view. No exceptions.
- [ ] A new policy calls a **named predicate** (`is_org_member`, `has_site_access`)
      rather than comparing a role inline.
- [ ] **No service-role key** anywhere in application code, env files, or CI logs.
- [ ] No secret, token, key or real credential in the diff. Check `.env.example`
      only has placeholders.
- [ ] Nothing was logged that contains a worker's name, phone, or location.

## Data access

- [ ] A `supervisor` can reach **only** sites assigned to them — tested, not assumed.
- [ ] A `supervisor` cannot read wage amounts. The one exception is advances on a site they
      are assigned to, which they hand over themselves (ADR-054).
- [ ] Only an `owner` can reopen a locked wage period.
- [ ] A view is `security_invoker`, so it never shows more than its tables allow.
- [ ] The query cannot be made to return another organisation's rows by changing
      an id in the request.

## Input

- [ ] Every user input is validated **server-side**, not only in the form.
- [ ] No string concatenation into SQL. Parameters only.
- [ ] File uploads check type and size; a filename cannot escape its folder.
- [ ] Numeric input that becomes money or hours is range-checked.

## Worker data — DPDP

- [ ] Consent is recorded before worker PII is entered.
- [ ] Deleting a user or worker **removes access, never history**.
- [ ] Location is captured once, on an explicit tap, never in the background.
- [ ] Data that leaves the system (exports) carries only what the role may see.
- [ ] Worker documents (ADR-095): owner only, no signed link. After a breach, switch `employee_documents`
      off, stop the access route, list the workers from `worker_document_views`, and tell them and the
      Data Protection Board.

## Offline and sync

- [ ] A replayed push creates no duplicate row.
- [ ] A device cannot overwrite a record a manager has already approved.
- [ ] The device id in a request is not trusted as an identity.

## Outbound calls (AI, ADR-064)

Outbound AI is paused for the pilot under ADR-071. The checklist below applies before an approved payload contract allows it to be enabled.

- [ ] The API key is **server only** (`ANTHROPIC_API_KEY`): never `NEXT_PUBLIC_`, never in the
      browser, the app or a log.
- [ ] Reads run **as the signed-in owner**. The organisation comes from the owner check in the
      route, never from the model; a foreign `site_id` or `period_id` returns nothing.
- [ ] The model can call **only the four named reads**. No table access, no model-written SQL,
      no write of any kind.
- [ ] **No free text** (`work_done`, `blockers`, `next_day_plan`, `review_note`) and no rupee
      amount is sent to the model; only status, counts, hours and flags.
- [ ] The route refuses a missing or foreign Origin, a non-owner and a signed-out caller **before**
      the limit is counted, and counts the limit **before** the model is called.
- [ ] No test makes a real model call: the model is a fake.
- [ ] Nothing logged holds the question or a row; only an error name and status.

## Crash reporting (ADR-072)

- [ ] The Sentry DSN comes from `NEXT_PUBLIC_SENTRY_DSN` / `EXPO_PUBLIC_SENTRY_DSN` only. Unset means no reporter starts.
- [ ] No replay, no tracing sample rate, no breadcrumbs, no user id, and `dataCollection` (web) or `sendDefaultPii` (app) stays off.
- [ ] `beforeSend` copies an allowlist (type, scrubbed message, stack, release). A new field in `scrub.ts` is a privacy change: it needs the scrubber test and a privacy page update.
- [ ] The app keeps `enableNative: false`, so no event skips the scrubber.
- [ ] The CSP `connect-src` adds only the DSN's `https` ingest host.
- [ ] A crash event is never written to the outbox, the audit log or a table.

## Before approving

Ask yourself: **if this PR were malicious, what could it do?** If the answer is
"nothing much", approve. If you cannot tell, say so and ask.
