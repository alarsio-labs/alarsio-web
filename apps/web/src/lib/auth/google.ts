/** The sign-in page with an error code, keeping `next` so an invite is not lost. */
export function signInPath(error: string, next: string): string {
  const q = new URLSearchParams({ error });
  if (next !== "/dashboard") q.set("next", next);
  return `/sign-in?${q.toString()}`;
}

/** The link behind "Continue with Google". */
export function googleHref(next: string): string {
  return next === "/dashboard" ? "/auth/google" : `/auth/google?next=${encodeURIComponent(next)}`;
}
