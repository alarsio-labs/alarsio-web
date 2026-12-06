import Link from "next/link";
import { messageFor } from "@/lib/messages";
import { toSiteRecord, type SiteRecord } from "@/lib/sites/rows";
import { isOn } from "@/lib/flags";
import { approvalTag, siteTag } from "@/lib/sites/screen";
import { ButtonLink } from "@/components/app/button";
import { Card } from "@/components/app/card";
import { DataTable } from "@/components/app/data-table";
import { Notice } from "@/components/app/notice";
import { PageHead } from "@/components/app/page-head";
import { StatusTag } from "@/components/app/status-tag";
import { requireSiteManager, showSiteReview } from "./guard";

const LIMIT = 500;

// `gated`: FLAG_SITE_APPROVAL is on, so a site that is not approved says so next to its status.
function SiteTable({ org, sites, caption, gated }: { org: string; sites: SiteRecord[]; caption: string; gated: boolean }) {
  return (
    <DataTable<SiteRecord>
      caption={caption}
      rows={sites}
      rowKey={(s) => s.id}
      minWidth={640}
      empty="None."
      columns={[
        { key: "name", label: "Site", render: (s) => <Link href={`/sites/${s.id}?org=${org}`} className="underline">{s.name}</Link> },
        { key: "address", label: "Address", render: (s) => s.address },
        {
          key: "status",
          label: "Status",
          render: (s) => {
            const t = siteTag(s.status);
            const a = approvalTag(s.approval_status);
            return (
              <>
                <StatusTag tone={t.tone}>{t.word}</StatusTag>
                {gated && s.approval_status !== "approved" && <> <StatusTag tone={a.tone}>{a.word}</StatusTag></>}
              </>
            );
          }
        },
        { key: "radius", label: "Geofence", numeric: true, render: (s) => `${s.geofence_radius_m} m` }
      ]}
    />
  );
}

export const metadata = { title: "Sites" };

export default async function SitesPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const { supabase, org } = await requireSiteManager(params.org, (o) => `/sites?org=${o}`);

  // The Sites module reads its own table. RLS (has_site_access) shows an owner every
  // site of the organisation, archived ones included, and a project manager only their sites.
  const [{ data, error: readError }, canReview] = await Promise.all([
    supabase
      .from("sites")
      .select("id, name, address, status, latitude, longitude, geofence_radius_m, archived_at, approval_status, rejection_reason")
      .eq("org_id", org)
      .order("name")
      .limit(LIMIT),
    showSiteReview(supabase, org)
  ]);

  const raw: unknown[] = Array.isArray(data) ? data : [];
  const all = raw.map(toSiteRecord).filter((s): s is SiteRecord => s !== null);
  const dropped = raw.length - all.length;
  const live = all.filter((s) => s.status !== "archived");
  const archived = all.filter((s) => s.status === "archived");
  const gated = isOn("SITE_APPROVAL");
  const waiting = canReview ? live.filter((s) => s.approval_status === "pending") : [];

  const error = messageFor(params.error) ?? (readError ? messageFor("generic") : null);
  const notice = params.archived === "1" ? "Site archived." : params.saved === "1" ? "Saved." : null;

  return (
    <main className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:py-10">
      <PageHead eyebrow={`${live.length} ${live.length === 1 ? "site" : "sites"} · ${archived.length} archived`} title="Sites" action={<ButtonLink href={`/sites/new?org=${org}`}>New site</ButtonLink>} />

      {error && <Notice kind="error">{error}</Notice>}
      {notice && !error && <Notice kind="info">{notice}</Notice>}
      {dropped > 0 && <Notice kind="error">Some sites could not be shown. Reload, and tell the team if this stays.</Notice>}

      {waiting.length > 0 && (
        <Card title={`Waiting for your approval (${waiting.length})`} id="si-waiting">
          <p className="ax-empty mb-3">A project manager created these. They take no records until you approve them.</p>
          <SiteTable org={org} sites={waiting} caption="Sites waiting for approval" gated={gated} />
        </Card>
      )}

      <Card title={`Sites (${live.length})`} id="si-live">
        {live.length === 0 ? (
          // A failed read says so in the notice above; it must not read as an empty organisation.
          !readError && <p className="ax-empty">No sites yet. Create the first one.</p>
        ) : (
          <SiteTable org={org} sites={live} caption="Sites" gated={gated} />
        )}
      </Card>

      {archived.length > 0 && (
        <Card title={`Archived (${archived.length})`} id="si-archived">
          <p className="ax-empty mb-3">Archived sites are read-only and keep their history.</p>
          <SiteTable org={org} sites={archived} caption="Archived sites" gated={gated} />
        </Card>
      )}

      {raw.length >= LIMIT && <p className="ax-empty">Showing the first {LIMIT} sites.</p>}
    </main>
  );
}
