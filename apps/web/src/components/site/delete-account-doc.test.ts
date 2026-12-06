import { describe, expect, it } from "vitest";
import { renderStatic } from "@/test-support/render";
import { SUPPORT_EMAIL } from "@/lib/site/contact";
import sitemap from "@/app/sitemap";
import { REQUEST_MAILTO, deleteAccountSections } from "./delete-account-doc";

const html = renderStatic(deleteAccountSections.map((s) => s.body));

describe("the delete-account page", () => {
  it("has the five parts, in order", () => {
    expect(deleteAccountSections.map((s) => s.id)).toEqual(["in-the-app", "removed", "stays", "sole-owner", "by-email"]);
  });

  it("gives every part a Hindi copy", () => {
    expect(html.match(/lang="hi"/g)).toHaveLength(deleteAccountSections.length);
  });

  it("names the app steps as the phone shows them", () => {
    expect(html).toContain("<strong>Profile</strong>");
    expect(html).toContain("<strong>Delete account</strong>");
    expect(html).toContain("password");
    expect(html).toContain("खाता हटाएँ");
  });

  it("says what stays: audit rows for 3 years", () => {
    expect(html).toContain("Audit records for at least 3 years");
    expect(html).toContain("no name or phone number in the snapshots");
    expect(html).toContain("3 साल");
  });

  it("tells the only owner to make another owner first", () => {
    expect(html).toContain("make another person an owner");
  });

  it("offers the support email, and asks to write from the account's email", () => {
    expect(REQUEST_MAILTO.startsWith(`mailto:${SUPPORT_EMAIL}?subject=`)).toBe(true);
    expect(html).toContain(`href="${REQUEST_MAILTO}"`);
    expect(html).toContain("Write from the email address on your account");
  });
});

describe("where the page is listed", () => {
  it("is in the sitemap", () => {
    expect(sitemap().some((e) => e.url.endsWith("/delete-account"))).toBe(true);
  });
});
