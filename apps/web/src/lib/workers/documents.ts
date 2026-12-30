// Employee documents (ADR-095). The database and the bucket hold the same limits.
export const DOCUMENT_BUCKET = "worker-documents";
export const DOCUMENT_KINDS = ["aadhaar", "pan", "bank_proof"] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];
export const DOCUMENT_MAX_BYTES = 4 * 1024 * 1024;

const EXTENSIONS = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as const;

/** The upload form's fields, or null when any of them would be refused. */
export function documentFields(form: FormData) {
  const kind = DOCUMENT_KINDS.find((k) => k === form.get("kind"));
  const file = form.get("file");
  const last4 = String(form.get("last4") ?? "").trim().toUpperCase();
  if (!kind || !(file instanceof File) || form.get("consent") !== "on") return null;
  if (!Object.hasOwn(EXTENSIONS, file.type) || file.size < 1 || file.size > DOCUMENT_MAX_BYTES) return null;
  if (last4 !== "" && !/^[0-9A-Z]{4}$/.test(last4)) return null;
  return { kind, file, last4: last4 || null, extension: EXTENSIONS[file.type as keyof typeof EXTENSIONS] };
}
