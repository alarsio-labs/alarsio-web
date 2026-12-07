// The grey blocks shown while a page loads: a title, an optional filter row and some cards of
// table rows, in the same grid as the page, so nothing jumps when the data arrives.
// The pulse is in console.css and runs only when the person has not asked for less motion.
import { LoadingLabel } from "./lang-provider";

export function PageSkeleton({ filters = 0, cards = 1, rows = 5 }: { filters?: number; cards?: number; rows?: number }) {
  const count = (n: number) => Array.from({ length: n }, (_, i) => i);
  return (
    <div role="status" aria-live="polite" className="app-loading mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:py-10">
      <LoadingLabel />
      <div className="app-loading-bar" aria-hidden="true" />
      <div aria-hidden="true" className="grid gap-6">
        <div className="grid gap-2">
          <div className="cx-skel h-4 w-24" />
          <div className="cx-skel h-8 w-56 max-w-full" />
        </div>
        {filters > 0 && (
          <div className="at-filters">
            {count(filters).map((i) => (
              <div key={i} className="cx-skel h-11" />
            ))}
          </div>
        )}
        {count(cards).map((c) => (
          <div key={c} className="cx-skel-card grid gap-3 p-4">
            <div className="cx-skel h-5 w-40" />
            {count(rows).map((i) => (
              <div key={i} className="cx-skel h-9" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
