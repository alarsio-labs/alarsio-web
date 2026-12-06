import { describe, expect, it } from "vitest";
import PrivacyPage from "@/app/(site)/privacy/page";
import { renderStatic } from "@/test-support/render";

describe("the privacy policy", () => {
  const html = renderStatic(PrivacyPage());

  it("describes site events, retained profile data and offline storage", () => {
    for (const detail of ["check-in and check-out", "profile photo", "encrypts saved offline work", "rounded coordinates"]) {
      expect(html).toContain(detail);
    }
    expect(html).not.toContain("Crash and error reports");
  });

  it("publishes the retention policy and limits of the owner export", () => {
    for (const detail of ["90 days", "35 days", "30 days", "12 months", "at least three years", "invite tokens and audit snapshots are excluded"]) {
      expect(html).toContain(detail);
    }
  });
});
