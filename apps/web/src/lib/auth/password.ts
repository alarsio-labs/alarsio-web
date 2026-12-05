// The one rule for a new password, shared by sign-up and "set a new password".
export const MIN_PASSWORD_LENGTH = 12;

export type PasswordProblem = "weak_password" | "password_mismatch";

/**
 * Null when the password is acceptable. Pass `confirm` when the form asks for the password twice;
 * leave it out (sign-up) to check the length only. The password is never trimmed.
 */
export function checkNewPassword(password: string, confirm?: string): PasswordProblem | null {
  if (password.length < MIN_PASSWORD_LENGTH || password.trim().length === 0) return "weak_password";
  if (confirm !== undefined && password !== confirm) return "password_mismatch";
  return null;
}

/** GoTrue records email recovery as OTP in its verification endpoint. */
export function isRecentEmailAuthentication(methods: unknown, at = Date.now()): boolean {
  const now = Math.floor(at / 1000);
  if (!Array.isArray(methods)) return false;
  return methods.some((entry: unknown) => {
    if (typeof entry !== "object" || entry === null) return false;
    const { method, timestamp } = entry as Record<string, unknown>;
    return (method === "otp" || method === "recovery") &&
      typeof timestamp === "number" && Number.isInteger(timestamp) &&
      timestamp >= now - 15 * 60 && timestamp <= now + 30;
  });
}
