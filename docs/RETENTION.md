# Retention operations

Audit, Retention & Guards owns this workflow. Anuradha coordinates evidence. Manish controls hosted settings and confirms the owners and deadlines under ADR-071. Verify the jobs on staging before enabling them on the hosted project.

| Data | Deadline | Operator and evidence |
| --- | --- | --- |
| Minimized audit events | Retain at least three years | Database operator. Verify the daily run in `purge_log`, including its cutoff and count. |
| Edit checks (`edit_reviews`) | With their audit event, or with the closed tenant | No separate job: the two runs above remove them (ADR-087). |
| Module switches (`org_modules`) | With the closed tenant | Each change also stays in the audit log for its own period (ADR-092). |
| Closed tenant records and photo objects | Delete within 90 days of closure | Audit, Retention & Guards records closure, requests removal of the tenant's objects and verifies `tenant_closures.purged_at`. |
| Backups and restore copies | 35 days maximum | Manish verifies backup and recovery-window settings, scheduled-copy expiry and oldest recoverable timestamps. |
| Technical and error logs | 30 days maximum | Manish verifies retention and exports in Supabase, Vercel and any SMTP or log provider. |
| Worker documents (Aadhaar, PAN, bank proof) | Until the owner deletes them, the worker is erased or the tenant closes (ADR-095) | The owner, from the worker's page. A withdrawn consent is a deletion. |
| Demo enquiries | 12 months from the enquirer's last message | The enquiry mailbox operator removes copies from the inbox, archive, trash, messaging and call history. |
| Android offline work and retained photos | Wipe on sign-out | Offline Sync verifies release behavior with a previously provisioned phone. |

## Schedule database retention

In staging, confirm the migrations, the existing three-year floor and availability of Supabase Cron. Schedule as the database operator after approval. PostgreSQL records the audit count in `purge_log` and the closed tenant's completion in `tenant_closures`.

```sql
select cron.schedule('alarsio-audit-retention', '15 2 * * *', 'select public.run_audit_retention()');
select cron.schedule('alarsio-tenant-retention', '25 * * * *', 'select public.run_tenant_retention()');
```

Check job history every day in `cron.job_run_details`. Investigate job errors and closures without `purged_at` after 89 days. Use only counts and opaque IDs in evidence.

```sql
select org_id, closed_at, closed_at + interval '90 days' as deadline
from public.tenant_closures
where purged_at is null and closed_at <= now() - interval '89 days'
order by closed_at;
```

## Close a tenant

1. Confirm the requester and the effective closure date through the existing support channel. Offer the owner their export while access is available. Match the organisation ID against the closure request.
2. On the effective date, the database operator calls `public.record_tenant_closure` with that organisation ID. The procedure removes memberships and invitations and records the timestamp. The user's separate accounts and other organisations remain available.
3. Through Supabase Storage administration, remove the objects under that organisation ID in the `report-photos`, `money-photos`, `material-request-photos`, `work-entry-photos`, `task-photos` and `worker-documents` buckets. Verify every prefix is empty before the 89-day job. The database purge waits while an object remains.
4. Verify the closure row has `purged_at` and the organisation and its operational rows are absent. Confirm older backups containing the tenant expire within the applicable 35-day backup window. Apply current closure records before returning any restored copy to service.

## Verify external deadlines

Set backup and log retention in the provider consoles before claiming enforcement. Review configured limits, external exports, manually downloaded backups and the oldest retained sample monthly. Re-run the review after changing plan or provider. For enquiries, review the mailbox, messaging and call history weekly and remove records ahead of the 12-month deadline. Record the date, operator, systems reviewed and counts, without recording contact details. Escalate any missed or unverified limit to Manish.
