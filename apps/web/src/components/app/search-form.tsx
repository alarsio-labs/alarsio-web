import { inputClass } from "@/components/form";
import { Button, ButtonLink } from "./button";

// A search box for a list on a page: a GET form back to the same path with ?q=, keeping the
// other params (org, site) as hidden fields. `q` must come from searchTerm().
export function SearchForm({
  hidden,
  q,
  label,
  clearHref,
  focus = false
}: {
  hidden: Record<string, string>;
  q: string;
  label: string;
  clearHref: string;
  /** Put the cursor in the box on arrival, on the page that is only a search. */
  focus?: boolean;
}) {
  return (
    <form method="get" className="mb-4 flex flex-wrap items-end gap-3">
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <label className="au-field-row">
        <span className="ax-eyebrow">{label}</span>
        <input name="q" type="search" defaultValue={q} maxLength={40} autoFocus={focus} className={inputClass} />
      </label>
      <Button type="submit" variant="secondary">Search</Button>
      {q && <ButtonLink href={clearHref} variant="secondary">Clear</ButtonLink>}
    </form>
  );
}
