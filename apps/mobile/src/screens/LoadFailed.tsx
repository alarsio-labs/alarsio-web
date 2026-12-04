// What a screen shows when it cannot read the phone's own records. It is the kit's ErrorState: the fixed
// sentence the screen always showed (never the error's text, ADR-029), and a way out (phone review, 12 Nov 2026).

import { ErrorState } from '../ui/ErrorState';

export function LoadFailed(props: { message: string; onRetry: () => void }) {
  return <ErrorState {...props} />;
}
