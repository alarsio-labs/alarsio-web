import { describe, expect, it } from "vitest";
import { shouldShowInstallHint } from "./install-hint";

const IPHONE_SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const IPHONE_CHROME =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0 Mobile/15E148 Safari/604.1";
const ANDROID_CHROME =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36";
const DESKTOP_SAFARI =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";

const show = (userAgent: string, standalone = false, dismissed = false) =>
  shouldShowInstallHint({ userAgent, standalone, dismissed });

describe("shouldShowInstallHint", () => {
  it("shows in Safari on an iPhone", () => {
    expect(show(IPHONE_SAFARI)).toBe(true);
  });
  it("does not show in Chrome on an iPhone", () => {
    expect(show(IPHONE_CHROME)).toBe(false);
  });
  it("does not show on Android or on a desktop", () => {
    expect(show(ANDROID_CHROME)).toBe(false);
    expect(show(DESKTOP_SAFARI)).toBe(false);
  });
  it("does not show when already opened from the Home Screen", () => {
    expect(show(IPHONE_SAFARI, true)).toBe(false);
  });
  it("does not show after it was closed", () => {
    expect(show(IPHONE_SAFARI, false, true)).toBe(false);
  });
});
