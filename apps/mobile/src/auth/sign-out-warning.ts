// What sign-out says about this user's records the server has not accepted.
// ADR-070 wipes work saved only on this device after explicit sign-out.

export type UnsentCounts = { waiting: number; needFix: number };

const records = (n: number) => (n === 1 ? '1 record' : `${n} records`);

export function signOutWarning(counts: UnsentCounts | null): string | null {
  if (counts === null) {
    return 'Could not check for unsent records. Signing out clears all work saved only on this phone.';
  }
  const parts: string[] = [];
  if (counts.waiting > 0) {
    parts.push(`${records(counts.waiting)} waiting to send.`);
  }
  if (counts.needFix > 0) {
    parts.push(`${records(counts.needFix)} ${counts.needFix === 1 ? 'needs' : 'need'} a fix before saving.`);
  }
  return parts.length > 0 ? [...parts, 'Signing out clears these records from this phone.'].join(' ') : null;
}
