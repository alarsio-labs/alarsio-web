import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthUser, supabaseServer } from "@/lib/supabase/server";
import { messageFor } from "@/lib/messages";
import { UUID } from "@/lib/uuid";
import { searchTerm } from "@/lib/app/search";
import { statusFilter } from "@/lib/workers/form";
import { siteFilter } from "@/lib/sites/filter";
import { SiteTabs } from "@/components/app/site-tabs";
import { Field, buttonClass, inputClass } from "@/components/form";
import { ButtonLink } from "@/components/app/button";
import { Card } from "@/components/app/card";
import { DataTable } from "@/components/app/data-table";
import { Notice } from "@/components/app/notice";
import { PageHead } from "@/components/app/page-head";
import { StatusTag } from "@/components/app/status-tag";
import { ImportPanel } from "./import-panel";
import { addWorker } from "./actions";

const PAGE = 200;

type WorkerRow = {
  id: string;
  code: string;
  full_name: string;
  trade: string;
  pay_type: string;
  status: string;
  phone: string | null;
  anonymized_at: string | null;
};

function isWorkerRow(r: unknown): r is WorkerRow {
  if (typeof r !== "object" || r === null) return false;
  const o = r as Record<string, unknown>;
  return (
    ["id", "code", "full_name", "trade", "pay_type", "status"].every((k) => typeof o[k] === "string") &&
    (o.phone === null || typeof o.phone === "string") &&
    (o.anonymized_at === null || typeof o.anonymized_at === "string")
  );
}

export const metadata = { title: "Workers" };

export default async function WorkersPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const org = params.org;
  if (typeof org !== "string" || !UUID.test(org)) redirect("/dashboard");
  const pageNo = Math.max(1, Math.min(1000, Number.parseInt(typeof params.page === "string" ? params.page : "1", 10) || 1));
  const from = (pageNo - 1) * PAGE;
  const q = searchTerm(params.q);
  const status = statusFilter(params.status);
  const siteId = siteFilter(params.site);
  const qs = (siteId ? `&site=${siteId}` : "") + (q ? `&q=${encodeURIComponent(q)}` : "") + (status ? `&status=${status}` : "");
  const filtered = q || status;

  const supabase = await supabaseServer();
  const {
    data: { user }
  } = await getAuthUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(`/workers?org=${org}${siteId ? `&site=${siteId}` : ""}`)}`);

  // Workers on a site come through Workforce's roster view, then the list is cut to their ids.
  // A site the caller cannot see (RLS on site_directory) drops the filter.
  const [{ data: siteRow }, { data: rosterData }] = siteId
    ? await Promise.all([
        supabase.from("site_directory").select("name").eq("id", siteId).eq("org_id", org).maybeSingle(),
        supabase.from("worker_roster").select("worker_id").eq("org_id", org).eq("site_id", siteId).is("unassigned_at", null)
      ])
    : [{ data: null }, { data: null }];
  if (siteId && !siteRow) redirect(`/workers?org=${org}`);
  const siteWorkerIds = Array.isArray(rosterData) ? rosterData.map((r) => r.worker_id).filter((v): v is string => typeof v === "string") : null;

  let workerList = supabase
    .from("workers")
    .select("id, code, full_name, trade, pay_type, status, phone, anonymized_at", { count: "exact" })
    .eq("org_id", org)
    .match(status ? { status } : {});
  // searchTerm() leaves only letters, digits, space, - and +, so q is safe inside the filter.
  if (q) workerList = workerList.or(`code.ilike.%${q}%,full_name.ilike.%${q}%,trade.ilike.%${q}%`);
  if (siteId) workerList = workerList.in("id", siteWorkerIds ?? []);

  // Owners and project managers manage workers (can_manage_sites); an
  // accountant reads them to pay them (can_view_wages, ADR-011 W10).
  // RLS filters the list either way.
  const [{ data: orgRow }, { data: canManage }, { data: canWages }, { data: workers, count }] = await Promise.all([
    supabase.from("organizations").select("name").eq("id", org).maybeSingle(),
    supabase.rpc("can_manage_sites", { p_org_id: org }),
    supabase.rpc("can_view_wages", { p_org_id: org }),
    // Sort numeric worker codes across all matches before taking the page.
    workerList.order("worker_code_sort_key").order("code").range(from, from + PAGE - 1)
  ]);
  if (!orgRow || (canManage !== true && canWages !== true)) redirect("/dashboard");

  const rows = Array.isArray(workers) ? workers.filter(isWorkerRow) : [];
  const total = typeof count === "number" ? count : rows.length;
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const error = messageFor(params.error);

  return (
    <main className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:py-10">
      <PageHead eyebrow={siteRow ? `${orgRow.name} · ${siteRow.name}` : orgRow.name} title="Workers" />
      {siteId && (
        <>
          <SiteTabs org={org} siteId={siteId} pathname="/workers" />
          <p className="ax-empty">
            Workers on {siteRow?.name}. <Link href={`/workers?org=${org}`} className="underline">Show all workers</Link>
          </p>
        </>
      )}

      {error && <Notice kind="error">{error}</Notice>}

      {canManage === true && (
        <div className="ov-columns">
          <Card title="Add a worker" id="wk-add">
            <form action={addWorker} className="space-y-3">
              <input type="hidden" name="org_id" value={org} />
              <Field label="Name">
                <input name="full_name" required maxLength={120} className={inputClass} />
              </Field>
              <Field label="Trade">
                <input name="trade" required maxLength={60} placeholder="mason, helper, carpenter…" className={inputClass} />
              </Field>
              <Field label="Pay type">
                <select name="pay_type" defaultValue="daily" className={inputClass}>
                  <option value="daily">Daily</option>
                  <option value="hourly">Hourly</option>
                </select>
              </Field>
              <Field label="Phone">
                <input name="phone" type="tel" required maxLength={20} placeholder="98765 43210" className={inputClass} />
              </Field>
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" name="consent_attested" required />
                The worker agreed to the collection of their name and phone number.
              </label>
              <button type="submit" className={buttonClass}>Add worker</button>
            </form>
          </Card>
          <Card title="Import from a file" id="wk-import">
            <ImportPanel orgId={org} />
          </Card>
        </div>
      )}

      <Card title={filtered ? `Matching workers (${total})` : `Workers (${total})`} id="wk-list">
        <form action="/workers" className="mb-4 flex flex-wrap items-end gap-3">
          <input type="hidden" name="org" value={org} />
          {siteId && <input type="hidden" name="site" value={siteId} />}
          <Field label="Search by name, code or trade">
            <input name="q" type="search" defaultValue={q} maxLength={40} className={inputClass} />
          </Field>
          <Field label="Status">
            <select name="status" defaultValue={status} className={inputClass}>
              <option value="">All</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </Field>
          <button type="submit" className={buttonClass}>Search</button>
          {filtered && <ButtonLink href={`/workers?org=${org}${siteId ? `&site=${siteId}` : ""}`} variant="secondary">Clear</ButtonLink>}
        </form>
        <DataTable<WorkerRow>
          caption="Workers"
          rows={rows}
          rowKey={(w) => w.id}
          minWidth={600}
          empty={filtered ? "No worker matches that search." : "No workers yet."}
          columns={[
            { key: "code", label: "Code", render: (w) => w.code },
            { key: "name", label: "Name", render: (w) => <Link href={`/workers/${w.id}?org=${org}`} className="underline">{w.full_name}</Link> },
            { key: "trade", label: "Trade", render: (w) => w.trade },
            { key: "pay", label: "Pay", render: (w) => (w.pay_type === "hourly" ? "Hourly" : "Daily") },
            // An old worker with no phone is asked for one on the next edit; an anonymized one never has it.
            { key: "phone", label: "Phone", render: (w) => w.phone ?? (w.status === "active" ? <StatusTag tone="attention">Missing</StatusTag> : "—") },
            { key: "status", label: "Status", render: (w) => <StatusTag tone={w.status === "active" && !w.anonymized_at ? "ink" : "muted"}>{w.anonymized_at ? "Removed" : w.status === "active" ? "Active" : "Inactive"}</StatusTag> }
          ]}
        />
        {pages > 1 && (
          <nav className="mt-4 flex flex-wrap items-center gap-3" aria-label="Pages">
            {pageNo > 1 && <ButtonLink href={`/workers?org=${org}${qs}&page=${pageNo - 1}`} variant="secondary">← Previous</ButtonLink>}
            <span className="ax-empty">Page {pageNo} of {pages}</span>
            {pageNo < pages && <ButtonLink href={`/workers?org=${org}${qs}&page=${pageNo + 1}`} variant="secondary">Next →</ButtonLink>}
          </nav>
        )}
      </Card>
    </main>
  );
}
