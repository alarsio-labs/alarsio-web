import { describe, expect, it } from "vitest";
import { CTA, DAY_RECORD, FAQ, FEATURES, HEATMAP, HERO, MARQUEE, PILOT, PRICING, PROBLEMS, ROLES, STEPS, TRUST } from "./content";
import { PILOT_PROOFS } from "./pilot-proofs";
import { HI_PRICING } from "./content-hi";

const ALL = { HERO, MARQUEE, PROBLEMS, FEATURES, ROLES, STEPS, DAY_RECORD, HEATMAP, TRUST, FAQ, PILOT, PRICING, CTA };

describe("home page content", () => {
  it("has six features, five steps, three problems and one card per role, in order", () => {
    expect(FEATURES.items).toHaveLength(6);
    expect(STEPS.items).toHaveLength(5);
    expect(PROBLEMS.items).toHaveLength(3);
    expect(ROLES.cards.map((r) => r.role)).toEqual(["Owner", "Project manager", "Supervisor", "Accountant"]);
  });

  it("keeps the four facts the sign-in pages show", () => {
    expect(HERO.meta).toEqual(["Every site, every day", "2 to 20 sites", "Android and web", "For Indian contractors"]);
  });

  it("gives the day record one value per phase for every row and cue", () => {
    const phases = DAY_RECORD.status.length;
    expect(phases).toBe(4);
    expect(DAY_RECORD.cues).toHaveLength(phases);
    for (const row of DAY_RECORD.rows) expect(row.values).toHaveLength(phases);
  });

  it("reads 'pending' on the server row until the record is sent", () => {
    const server = DAY_RECORD.rows.find((r) => r.label === "Server");
    expect(server?.values[0]).toBe("pending");
    expect(server?.values[1]).toBe("on the server");
  });

  it("uses the phone's own status words, in order", () => {
    expect(DAY_RECORD.status.slice(0, 3)).toEqual(["Saved on this phone, waiting to send", "Sending…", "On the server"]);
  });

  it("sends every button to a page on this site", () => {
    expect(CTA.primary.href).toBe("/demo");
    expect(CTA.secondary.href).toBe("/sign-in");
    expect(CTA.download.href).toBe("/download");
    for (const r of ROLES.cards) expect(r.cta.href).toMatch(/^\/(demo|sign-in|download)$/);
  });

  it("measures four things in the pilot, and shows no result yet", () => {
    expect(PILOT.metrics).toHaveLength(4);
    expect(PILOT.cta.href).toBe("/demo");
    expect(PILOT_PROOFS).toEqual({ en: [], hi: [] });
  });

  it("says the pilot is free, and labels the sample data", () => {
    expect(CTA.note).toBe("Free during the pilot. No card needed.");
    expect(HERO.note.toLowerCase()).toContain("free during the pilot");
    expect(HEATMAP.caption.toLowerCase()).toContain("sample");
  });

  it("makes no audit-log claim, never claims a record is submitted, and quotes no price outside the pricing FAQ", () => {
    const words = JSON.stringify(ALL).toLowerCase();
    expect(words).not.toContain("audit log");
    expect(words).not.toContain("submitted");
    const unpriced = JSON.stringify({ ...ALL, PRICING: { ...PRICING, faq: [] } }).toLowerCase();
    expect(unpriced).not.toMatch(/₹|rs\.|per month|\/month/);
  });

  it("asks the same six pricing questions in both languages, and labels the figure", () => {
    expect(PRICING.faq).toHaveLength(6);
    expect(HI_PRICING.faq).toHaveLength(6);
    for (const [faq, label] of [[PRICING.faq, "Illustrative"], [HI_PRICING.faq, "उदाहरण"]] as const) {
      for (const f of faq.filter((x) => x.a.includes("₹"))) expect(f.a).toContain(label);
    }
  });

  it("fills every cell of the pricing comparison and asks no home question again", () => {
    const { columns, rows } = PRICING.compare;
    expect(columns).toHaveLength(4);
    for (const r of rows) expect(r.cells).toHaveLength(columns.length - 1);
    const home = new Set(FAQ.map((f) => f.q));
    for (const f of PRICING.faq) expect(home.has(f.q)).toBe(false);
  });

  it("tells a visitor how an account is made, not to sign up", () => {
    expect(STEPS.items[0]?.title).toBe("Book a free demo");
    expect(FAQ.some((f) => f.q === "How do I get an account?")).toBe(true);
  });

  it("has a question for each common worry, each asked once", () => {
    const qs = FAQ.map((f) => f.q);
    expect(new Set(qs).size).toBe(qs.length);
    expect(qs.length).toBeGreaterThanOrEqual(8);
  });
});
