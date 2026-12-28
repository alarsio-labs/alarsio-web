"use client";

import { buttonClasses } from "./button";
import { useT } from "./lang-provider";

// Excel is a file from the page's export route. PDF and Print use the browser's print dialog
// with the print styles in console.css, so there is no PDF library.
export function ExportBar({ excelHref }: { excelHref?: string }) {
  const t = useT();
  return (
    <div className="ax-export ax-noprint">
      {excelHref && <a href={excelHref} className={buttonClasses("secondary")}>{t("list.excel")}</a>}
      <button type="button" className={buttonClasses("secondary")} onClick={() => window.print()}>
        {t("list.print")}
      </button>
    </div>
  );
}
