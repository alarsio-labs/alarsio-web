export type AccountState = { status: "idle" } | { status: "saved" } | { status: "error"; message: string };

export const ACCOUNT_MESSAGE = {
  signed_out: "You are signed out. Sign in again.",
  profile_failed: "Your details could not be saved. Try again.",
  wrong_password: "That password is wrong.",
  password_failed: "Could not set the new password. Try a different one.",
  other_sessions: "Your password was changed. We could not sign out your other devices.",
  sole_owner: "You are the only owner of an organisation. Make someone else an owner first.",
  rate_limited: "Too many tries. Wait an hour, then try again.",
  delete_failed: "Your account could not be deleted. Nothing was removed. Try again."
} as const;

/** Maps a database error code from the deletion functions (ADR-066) to a message. */
export function deleteRefusal(code: string | undefined): string {
  if (code === "PT422") return ACCOUNT_MESSAGE.sole_owner;
  if (code === "PT429") return ACCOUNT_MESSAGE.rate_limited;
  return ACCOUNT_MESSAGE.delete_failed;
}
