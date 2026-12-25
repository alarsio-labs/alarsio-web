import { xlsxFile } from "@/lib/xlsx";
import { NUMERIC_COLUMNS, summaryTable, type SummaryRow } from "./summary";

/** The wage summary as an .xlsx file: a header row, one row per worker, a totals row. */
export function summaryXlsx(rows: readonly SummaryRow[], sheetName = "Wages"): Uint8Array {
  const t = summaryTable(rows);
  return xlsxFile(sheetName, [t.header, ...t.body, t.totals], {
    numeric: (r, c) => r > 0 && NUMERIC_COLUMNS.has(c),
    twoDecimals: true
  });
}
