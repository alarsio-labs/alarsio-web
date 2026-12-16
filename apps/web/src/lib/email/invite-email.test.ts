import { describe, expect, it } from "vitest";
import { buildInviteEmail, buildInviteShare, escapeHtml, inviteLink, whatsappShareUrl } from "./invite-email";

const token = "a".repeat(64);

describe("inviteLink", () => {
  it("builds the link from the site url and token", () => {
    expect(inviteLink("https://app.alarsio.in/", token)).toBe(`https://app.alarsio.in/invite/${token}`);
  });

  it("refuses anything that is not a 64-character hex token", () => {
    for (const bad of ["", "abc", "A".repeat(64), "../" + "a".repeat(61)]) {
      expect(() => inviteLink("https://x.in", bad)).toThrow();
    }
  });
});

describe("buildInviteEmail", () => {
  const base = { orgName: "Sharma Builders", inviterName: "Anil", role: "supervisor" as const, link: `https://x.in/invite/${token}`, validHours: 72 };

  it("names the org, the inviter, the role and the expiry", () => {
    const e = buildInviteEmail(base);
    expect(e.subject).toBe("Anil invited you to Sharma Builders on Alarsio");
    expect(e.text).toContain("as a supervisor");
    expect(e.text).toContain("expires in 72 hours");
    expect(e.text).toContain(base.link);
  });

  // ADR-065: the link only works for the invited address, so the email must not say anyone can use it.
  it("says the link only works for the address it was sent to", () => {
    const e = buildInviteEmail(base);
    expect(e.text).toContain("only works when you are signed in with the email address this was sent to");
    expect(e.text).not.toContain("Anyone with the link");
    expect(e.html).not.toContain("Anyone with the link");
  });

  it("escapes names in the html body", () => {
    const e = buildInviteEmail({ ...base, orgName: '<script>"x"</script>' });
    expect(e.html).not.toContain("<script>");
    expect(e.html).toContain("&lt;script&gt;&quot;x&quot;&lt;/script&gt;");
  });

  it("does not name a profile that still reads New user", () => {
    for (const inviterName of ["New user", "  "]) {
      const e = buildInviteEmail({ ...base, inviterName });
      expect(e.subject).toBe("You're invited to join Sharma Builders on Alarsio");
      expect(e.text).not.toContain("New user");
      expect(e.html).not.toContain("New user");
    }
  });

  it("puts the link in a button in the branded layout", () => {
    const e = buildInviteEmail(base);
    expect(e.html).toContain("ALAR<span");
    expect(e.html).toContain(`href="${base.link}"`);
  });

  it("keeps line breaks out of the subject", () => {
    const e = buildInviteEmail({ ...base, orgName: "A\r\nBcc: evil@x.in" });
    expect(e.subject).not.toMatch(/[\r\n]/);
  });

  it("escapes every html special character", () => {
    expect(escapeHtml(`&<>"'`)).toBe("&amp;&lt;&gt;&quot;&#39;");
  });
});

describe("buildInviteShare", () => {
  const base = {
    orgName: "Sharma Builders",
    inviterName: "Anil",
    role: "supervisor" as const,
    email: "ravi@example.com",
    link: `https://x.in/invite/${token}`,
    validHours: 72
  };

  it("opens with a Hindi line, then says who invited whom, as what", () => {
    const lines = buildInviteShare(base).split("\n\n");
    expect(lines[0]).toBe("Alarsio पर जुड़ने के लिए यह लिंक खोलें।");
    expect(lines[1]).toBe("Anil invited you to join Sharma Builders on Alarsio as a supervisor.");
  });

  it("puts the link once, on its own line, so WhatsApp makes it tappable", () => {
    const text = buildInviteShare(base);
    expect(text.split("\n").filter((line) => line === base.link)).toHaveLength(1);
    expect(text.split(base.link)).toHaveLength(2);
  });

  // ADR-065: only the invited address can accept, so the message names it.
  it("names the address to sign in with, and that the link works once for 72 hours", () => {
    const text = buildInviteShare(base);
    expect(text).toContain("Sign in or sign up with ravi@example.com.");
    expect(text).toContain("works once and expires in 72 hours");
  });

  it("reads right for every role", () => {
    const roles = { owner: "an owner", project_manager: "a project manager", supervisor: "a supervisor", accountant: "an accountant" } as const;
    for (const [role, label] of Object.entries(roles)) {
      expect(buildInviteShare({ ...base, role: role as keyof typeof roles })).toContain(`on Alarsio as ${label}.`);
    }
  });

  it("does not name a profile that still reads New user, and keeps line breaks out of the names", () => {
    for (const inviterName of ["New user", "  "]) {
      const text = buildInviteShare({ ...base, inviterName });
      expect(text).toContain("You're invited to join Sharma Builders on Alarsio as a supervisor.");
      expect(text).not.toContain("New user");
    }
    const text = buildInviteShare({ ...base, orgName: "A\r\nB", inviterName: "C\nD" });
    expect(text).toContain("C D invited you to join A B on Alarsio");
  });
});

describe("whatsappShareUrl", () => {
  it("encodes the text so line breaks, &, # and Hindi survive in the link", () => {
    const text = `नमस्ते\n\nhttps://x.in/invite/${token}?a=1&b=2#c`;
    const url = new URL(whatsappShareUrl(text));
    expect(url.origin + url.pathname).toBe("https://wa.me/");
    expect(url.searchParams.get("text")).toBe(text);
    expect(url.hash).toBe("");
  });
});
