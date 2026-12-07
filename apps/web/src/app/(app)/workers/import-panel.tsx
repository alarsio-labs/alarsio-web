"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Notice, buttonClass } from "@/components/form";
import { useT } from "@/components/app/lang-provider";
import { CsvError, parseCsv } from "@/lib/workers/csv";
import { reasonText } from "@/lib/workers/import-result";
import { checkFile, looksMisencoded, readRosterTable, type ImportRow } from "@/lib/workers/roster-file";
import { importWorkers, type ImportResultRow } from "./actions";

type Parsed = { name: string; rows: ImportRow[]; lines: number[]; warnings: string[] };
type Result = ImportResultRow & { line: number };

async function readFile(file: File, misencoded: string): Promise<unknown[][]> {
  if (file.name.toLowerCase().endsWith(".csv")) {
    const text = await file.text();
    if (looksMisencoded(text)) {
      throw new CsvError(misencoded);
    }
    return parseCsv(text);
  }
  // Loaded only when someone picks an Excel file. Read in the browser: the
  // file itself is never uploaded, only the rows. Only the first sheet is read.
  const { readSheet } = await import("read-excel-file/browser");
  return (await readSheet(file)) as unknown[][];
}

export function ImportPanel({ orgId }: { orgId: string }) {
  const t = useT();
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [results, setResults] = useState<Result[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [consentAttested, setConsentAttested] = useState(false);
  const [pending, startTransition] = useTransition();
  // A slower read of an earlier file must not replace a newer one.
  const readId = useRef(0);
  // The file is read in the browser, so the input works only once this script runs. Until
  // then it is disabled: a file picked earlier was silently ignored on a slow connection.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);

  const onFile = async (input: HTMLInputElement) => {
    const file = input.files?.[0];
    // Clear the input so picking the same, corrected file fires again.
    input.value = "";
    const id = ++readId.current;
    setParsed(null);
    setConsentAttested(false);
    setProblems([]);
    setResults(null);
    setError(null);
    if (!file) return;
    const fileProblem = checkFile(file.name, file.size);
    if (fileProblem) {
      setProblems([fileProblem]);
      return;
    }
    try {
      const roster = readRosterTable(await readFile(file, t("wk.imp.misencoded")));
      if (id !== readId.current) return;
      if (roster.problems.length > 0) setProblems(roster.problems);
      else setParsed({ name: file.name, rows: roster.rows, lines: roster.lines, warnings: roster.warnings });
    } catch (e) {
      if (id !== readId.current) return;
      setProblems([e instanceof CsvError ? e.message : t("wk.imp.cantRead")]);
    }
  };

  const onImport = () => {
    if (!parsed || !consentAttested) return;
    const { rows, lines } = parsed;
    startTransition(async () => {
      try {
        const outcome = await importWorkers(orgId, rows, consentAttested);
        if (outcome.ok) {
          setResults(outcome.results.map((r) => ({ ...r, line: lines[r.row - 1] ?? r.row + 1 })));
          setParsed(null);
        } else {
          setError(outcome.message);
        }
      } catch {
        setError(t("wk.imp.notSent"));
      }
    });
  };

  const count = (kind: ImportResultRow["result"]) => results?.filter((r) => r.result === kind).length ?? 0;
  const failed = results?.filter((r) => r.result === "rejected" || r.result === "skipped") ?? [];

  return (
    <div className="space-y-4">
      <p className="text-sm text-neutral-600">
        {t("wk.imp.help")}{" "}
        <a href="/workers-template.csv" download className="underline">{t("wk.imp.template")}</a>
      </p>
      <input
        type="file"
        accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        onChange={(e) => void onFile(e.currentTarget)}
        className="block w-full text-sm disabled:cursor-wait disabled:opacity-60"
        aria-label={t("wk.imp.fileLabel")}
        disabled={!ready}
        aria-describedby={ready ? undefined : "import-loading"}
      />
      {!ready && (
        <p id="import-loading" className="text-xs text-neutral-500">
          {t("wk.imp.getting")}
        </p>
      )}

      {problems.length > 0 && (
        <Notice kind="error">
          {problems.map((p) => (
            <span key={p} className="block">{p}</span>
          ))}
        </Notice>
      )}
      {error && <Notice kind="error">{error}</Notice>}

      {parsed && (
        <div className="space-y-3">
          <Notice kind="info">
            {t(parsed.rows.length === 1 ? "wk.imp.ready.one" : "wk.imp.ready.other", { name: parsed.name, n: parsed.rows.length })}
          </Notice>
          {parsed.warnings.map((w) => (
            <Notice key={w} kind="error">{w}</Notice>
          ))}
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" checked={consentAttested} onChange={(event) => setConsentAttested(event.target.checked)} />
            {t("wk.imp.consent")}
          </label>
          <button type="button" onClick={onImport} disabled={pending || !consentAttested} className={buttonClass}>
            {pending ? t("wk.imp.importing") : t("wk.imp.importN", { n: parsed.rows.length })}
          </button>
        </div>
      )}

      {results && (
        <div className="space-y-3">
          <Notice kind="info">
            {t("wk.imp.summary", { created: count("created"), updated: count("updated"), rejected: count("rejected"), skipped: count("skipped") })}
          </Notice>
          {failed.length > 0 && (
            <>
              <ul className="divide-y divide-neutral-200 border border-neutral-200 bg-white text-sm">
                {failed.map((r) => (
                  <li key={r.row} className="px-3 py-2">
                    {t("wk.imp.line", { line: r.line, code: r.code ? ` (${r.code})` : "", reason: reasonText(r.reason) })}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}
