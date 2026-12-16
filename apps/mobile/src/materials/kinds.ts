// The four kinds of material movement the server accepts (ADR-015). Owner: Materials (Nikhil).

import i18n from '../i18n';

export const MATERIAL_KINDS = ['opening', 'receipt', 'usage', 'adjustment'] as const;

export type MaterialKind = (typeof MATERIAL_KINDS)[number];

/** The two a supervisor uses every day. Opening stock and adjustments sit behind "More". */
export const DAILY_KINDS: readonly MaterialKind[] = ['usage', 'receipt'];
export const MORE_KINDS: readonly MaterialKind[] = ['opening', 'adjustment'];

/** What the supervisor sees on the buttons, in the app's language. */
export function kindLabel(kind: MaterialKind): string {
  return i18n.t(`siteMaterials.kind.${kind}`);
}
