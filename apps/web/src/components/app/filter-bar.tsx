import { inputClass } from "@/components/form";
import { t, type Lang } from "@/lib/i18n";
import type { ListFilters } from "@/lib/list/state";
import { buttonClasses, ButtonLink } from "./button";

// The filter bar of a list page: a GET form back to the same path, so the filters are in the URL.
// A new filter starts again at page 1. Each field is drawn only when the page asks for it.

export type Choice = { id: string; name: string };
type Select = { name: string; label: string; options: readonly Choice[]; value: string; allLabel?: string };

export function FilterBar({
  lang = "en",
  hidden,
  values,
  dates = false,
  selects = [],
  search,
  clearHref
}: {
  lang?: Lang;
  hidden: Record<string, string>;
  values: ListFilters;
  dates?: boolean;
  selects?: readonly Select[];
  search?: string;
  clearHref: string;
}) {
  const active = Boolean(values.from || values.to || values.person || values.q || selects.some((s) => s.allLabel && s.value));
  return (
    <form method="get" className="ax-filters ax-noprint">
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {dates &&
        (["from", "to"] as const).map((name) => (
          <label key={name} className="au-field-row">
            <span className="ax-eyebrow">{t(lang, name === "from" ? "common.from" : "common.to")}</span>
            <input name={name} type="date" defaultValue={values[name]} className={inputClass} />
          </label>
        ))}
      {selects.map((s) => (
        <label key={s.name} className="au-field-row">
          <span className="ax-eyebrow">{s.label}</span>
          <select name={s.name} defaultValue={s.value} className={inputClass}>
            {s.allLabel && <option value="">{s.allLabel}</option>}
            {s.options.map((o) => (
              <option key={o.id} value={o.id}>{o.name}</option>
            ))}
          </select>
        </label>
      ))}
      {search && (
        <label className="au-field-row">
          <span className="ax-eyebrow">{search}</span>
          <input name="q" type="search" defaultValue={values.q} maxLength={40} className={inputClass} />
        </label>
      )}
      <button type="submit" className={buttonClasses("secondary")}>{t(lang, "list.apply")}</button>
      {active && <ButtonLink href={clearHref} variant="secondary">{t(lang, "list.clear")}</ButtonLink>}
    </form>
  );
}
