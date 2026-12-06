// The phone a person shows to their team (profiles.phone). The database checks the same shape.

const PHONE = /^[0-9+][0-9 ()-]{5,19}$/;

export type PhoneResult = { ok: true; phone: string | null } | { ok: false };

/** An empty phone means "not added" (null). Anything else must be 6 to 20 characters. */
export function parsePhone(raw: unknown): PhoneResult {
  const phone = typeof raw === "string" ? raw.trim() : "";
  if (!phone) return { ok: true, phone: null };
  return PHONE.test(phone) ? { ok: true, phone } : { ok: false };
}

export const PHONE_MESSAGE = "Use 6 to 20 characters: digits, spaces, + ( ) -.";
