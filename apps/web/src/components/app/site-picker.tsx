import { inputClass } from "@/components/form";
import { buttonClasses } from "./button";

// Chooses a site for the page it is on: a GET form back to the same path with ?site=.
// `sites` must come from site_directory, which RLS already cuts to the sites the viewer
// can see, so an accountant is only offered the sites they are assigned to.
export function SitePicker({
  org,
  sites,
  value,
  allLabel
}: {
  org: string;
  sites: readonly { id: string; name: string }[];
  value: string | null;
  allLabel?: string;
}) {
  return (
    <form method="get" className="flex flex-wrap items-end gap-3">
      <input type="hidden" name="org" value={org} />
      <label className="au-field-row">
        <span className="ax-eyebrow">Site</span>
        <select name="site" defaultValue={value ?? ""} required={!allLabel} className={inputClass}>
          {allLabel && <option value="">{allLabel}</option>}
          {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </label>
      <button type="submit" className={buttonClasses("secondary")}>Show</button>
    </form>
  );
}
