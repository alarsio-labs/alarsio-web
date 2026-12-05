import { describe, expect, it } from "vitest";
import { checkNewPassword } from "./password";

describe("checkNewPassword", () => {
  it("accepts 12 characters or more that match", () => {
    expect(checkNewPassword("bright river", "bright river")).toBeNull();
    expect(checkNewPassword("a much longer passphrase", "a much longer passphrase")).toBeNull();
  });

  it("rejects fewer than 12 characters, even when both fields match", () => {
    expect(checkNewPassword("elevenChars", "elevenChars")).toBe("weak_password");
    expect(checkNewPassword("", "")).toBe("weak_password");
  });

  it("rejects two different passwords", () => {
    expect(checkNewPassword("bright river", "bright creek")).toBe("password_mismatch");
    expect(checkNewPassword("bright river", "")).toBe("password_mismatch");
  });

  it("reports a short password before a mismatch", () => {
    expect(checkNewPassword("123", "456")).toBe("weak_password");
  });

  it("checks the length only when there is no confirmation field", () => {
    expect(checkNewPassword("bright river")).toBeNull();
    expect(checkNewPassword("elevenChars")).toBe("weak_password");
  });

  it("keeps spaces in a passphrase and refuses an all-whitespace password", () => {
    expect(checkNewPassword(" bright river ", " bright river ")).toBeNull();
    expect(checkNewPassword(" ".repeat(12), " ".repeat(12))).toBe("weak_password");
    expect(checkNewPassword("abc ", "abc")).toBe("weak_password");
  });
});
