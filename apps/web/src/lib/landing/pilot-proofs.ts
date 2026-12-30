export type PilotProof = {
  // A company name, or a description such as "<city> contractor, <n> active sites".
  companyLabel: string;
  beforeAfterMetric: string;
  ownerQuote: string;
};

// Empty on purpose: no card renders until there is a real result. Add an entry only with the
// owner's written permission, in that page's language. Never a placeholder.
export const PILOT_PROOFS: Record<"en" | "hi", PilotProof[]> = { en: [], hi: [] };
