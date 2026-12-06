/** A safe search word from a URL: letters, marks (Hindi vowel signs), digits, space, - and + only, at most 40. */
export function searchTerm(raw: unknown): string {
  return typeof raw === "string" ? raw.replace(/[^\p{L}\p{M}\p{N} +-]/gu, "").trim().slice(0, 40) : "";
}

/** True when every word of `q` appears in one of the fields. Case does not matter; an empty `q` matches all. */
export function matchesText(q: string, ...fields: (string | null | undefined)[]): boolean {
  const text = fields.join(" ").toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => text.includes(w));
}
