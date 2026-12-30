import { Field, inputClass } from "@/components/form";
import { Button } from "@/components/app/button";
import { Card } from "@/components/app/card";
import { Notice } from "@/components/app/notice";
import { formatInstant } from "@/lib/dates";
import { t as tr, type Lang } from "@/lib/i18n";
import { DOCUMENT_KINDS } from "@/lib/workers/documents";
import { addDocument, deleteDocument } from "./actions";

export type WorkerDocument = { id: string; kind: string; last4: string | null; created_at: string };

/** The owner's Documents tab: one card per type (ADR-095). */
export function Documents({
  lang,
  orgId,
  workerId,
  documents,
  canAdd,
  enabled
}: {
  lang: Lang;
  orgId: string;
  workerId: string;
  documents: WorkerDocument[];
  canAdd: boolean;
  enabled: boolean;
}) {
  const t = (key: Parameters<typeof tr>[1], vars?: Parameters<typeof tr>[2]) => tr(lang, key, vars);
  const hidden = (
    <>
      <input type="hidden" name="org_id" value={orgId} />
      <input type="hidden" name="worker_id" value={workerId} />
    </>
  );
  return (
    <>
      {!enabled && <Notice kind="info">{t("doc.off")}</Notice>}
      {DOCUMENT_KINDS.map((kind) => {
        const doc = documents.find((d) => d.kind === kind);
        if (!doc && !canAdd) return null;
        return (
          <Card key={kind} title={t(`doc.kind.${kind}`)} id={`wk-doc-${kind}`}>
            <p className="ax-empty mb-3">{t(`doc.why.${kind}`)}</p>
            {doc ? (
              <div className="space-y-3">
                <p>
                  {t("doc.added", { day: formatInstant(doc.created_at, lang) })}
                  {doc.last4 ? ` · ${t("doc.ending", { last4: doc.last4 })}` : ""}
                </p>
                <form action={`/workers/${workerId}/documents/${doc.id}?org=${orgId}`} method="post" target="_blank">
                  <Button type="submit">{t("doc.view")}</Button>
                </form>
                <form action={deleteDocument} className="space-y-3">
                  {hidden}
                  <input type="hidden" name="document_id" value={doc.id} />
                  <label className="flex items-start gap-2 text-sm">
                    <input type="checkbox" name="confirm" value="yes" required /> {t("doc.confirmDelete")}
                  </label>
                  <Button type="submit" variant="secondary">{t("doc.delete")}</Button>
                </form>
              </div>
            ) : (
              <form action={addDocument} className="max-w-md space-y-3">
                {hidden}
                <input type="hidden" name="kind" value={kind} />
                {kind === "aadhaar" && <Notice kind="info">{t("doc.mask")}</Notice>}
                <Field label={t("doc.photo")}>
                  <input name="file" type="file" required accept="image/jpeg,image/png,image/webp" className={inputClass} />
                </Field>
                <Field label={t("doc.last4")}>
                  <input name="last4" maxLength={4} pattern="[0-9A-Za-z]{4}" autoComplete="off" className={inputClass} />
                </Field>
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" name="consent" required /> {t("doc.consent")}
                </label>
                <Button type="submit">{t("doc.upload")}</Button>
              </form>
            )}
          </Card>
        );
      })}
    </>
  );
}
