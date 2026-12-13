"use client";

import { useMemo, useState, useTransition } from "react";
import { Notice, buttonClass, inputClass } from "@/components/form";
import { useT } from "@/components/app/lang-provider";
import { reasonText } from "@/lib/workers/import-result";
import { readPastedWorkers } from "@/lib/workers/paste-lines";
import { pasteWorkers, type ImportResultRow } from "./actions";

type Result = ImportResultRow & { line: number };

export function PastePanel({ orgId }: { orgId: string }) {
  const t = useT();
  const [text, setText] = useState("");
  const [consentAttested, setConsentAttested] = useState(false);
  const [results, setResults] = useState<Result[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const pasted = useMemo(() => readPastedWorkers(text), [text]);
  const ready = pasted.rows.length > 0 && pasted.problems.length === 0;

  const onAdd = () => {
    if (!ready || !consentAttested) return;
    const { rows, lines } = pasted;
    startTransition(async () => {
      try {
        const outcome = await pasteWorkers(orgId, rows, consentAttested);
        if (outcome.ok) {
          setResults(outcome.results.map((r) => ({ ...r, line: lines[r.row - 1] ?? r.row })));
          setText("");
          setConsentAttested(false);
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
    <div className="space-y-3">
      <p className="text-sm font-medium">{t("wk.paste.label")}</p>
      <p className="text-sm text-neutral-600">{t("wk.paste.help")}</p>
      <textarea
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setResults(null);
          setError(null);
        }}
        rows={5}
        className={inputClass}
        placeholder={t("wk.paste.placeholder")}
        aria-label={t("wk.paste.label")}
        spellCheck={false}
      />

      {pasted.problems.length > 0 && (
        <Notice kind="error">
          {pasted.problems.map((p) => (
            <span key={p} className="block">{p}</span>
          ))}
        </Notice>
      )}
      {error && <Notice kind="error">{error}</Notice>}

      {ready && (
        <div className="space-y-3">
          <Notice kind="info">{t(pasted.rows.length === 1 ? "wk.paste.ready.one" : "wk.paste.ready.other", { n: pasted.rows.length })}</Notice>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" checked={consentAttested} onChange={(event) => setConsentAttested(event.target.checked)} />
            {t("wk.paste.consent")}
          </label>
          <p className="text-xs text-neutral-500">{t("wk.paste.note")}</p>
          <button type="button" onClick={onAdd} disabled={pending || !consentAttested} className={buttonClass}>
            {pending ? t("wk.paste.adding") : t("wk.paste.addN", { n: pasted.rows.length })}
          </button>
        </div>
      )}

      {results && (
        <div className="space-y-3">
          <Notice kind="info">
            {t("wk.imp.summary", { created: count("created"), updated: count("updated"), rejected: count("rejected"), skipped: count("skipped") })}
          </Notice>
          {failed.length > 0 && (
            <ul className="divide-y divide-neutral-200 border border-neutral-200 bg-white text-sm">
              {failed.map((r) => (
                <li key={r.row} className="px-3 py-2">
                  {t("wk.imp.line", { line: r.line, code: "", reason: reasonText(r.reason) })}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
