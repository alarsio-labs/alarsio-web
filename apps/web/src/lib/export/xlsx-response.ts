import { NextResponse } from "next/server";
import { xlsxFile } from "@/lib/xlsx";

/** A list as an .xlsx download: a header row, then the rows. `money` lists the columns written as numbers. */
export function xlsxResponse(
  fileName: string,
  sheetName: string,
  header: readonly string[],
  rows: readonly (readonly string[])[],
  money: readonly number[] = []
): NextResponse {
  const file = xlsxFile(sheetName, [header, ...rows], { numeric: (r, c) => r > 0 && money.includes(c), twoDecimals: true });
  return new NextResponse(new Blob([file as BlobPart]), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="${fileName}"`,
      "cache-control": "no-store",
      "x-content-type-options": "nosniff"
    }
  });
}
