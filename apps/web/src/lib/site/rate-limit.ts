// A fixed-window counter in server memory, for a public form that has no signed-in user.
// Each server instance counts alone, so it slows a script down rather than giving a hard limit.
export function createLimiter(max: number, windowMs: number) {
  const seen = new Map<string, { hits: number; endsAt: number }>();
  return (key: string, now: number): boolean => {
    // Drop finished windows now and then, so the map does not grow without end.
    if (seen.size >= 1000) for (const [k, v] of seen) if (v.endsAt <= now) seen.delete(k);
    const open = seen.get(key);
    if (!open || open.endsAt <= now) {
      seen.set(key, { hits: 1, endsAt: now + windowMs });
      return true;
    }
    open.hits += 1;
    return open.hits <= max;
  };
}
