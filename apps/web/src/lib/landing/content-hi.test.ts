import { describe, expect, it } from "vitest";
import { FEATURES, PILOT, PRICING, PROBLEMS, STEPS } from "./content";
import { HI_CONTACT, HI_CTA, HI_DOWNLOAD, HI_HOME, HI_PILOT, HI_PRICING } from "./content-hi";

const strings = (v: unknown): string[] =>
  typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(strings) : [];

describe("Hindi page content", () => {
  it("has the same number of cards, steps and questions as the English page", () => {
    expect(HI_HOME.problems.items).toHaveLength(PROBLEMS.items.length);
    expect(HI_HOME.features.items).toHaveLength(FEATURES.items.length);
    expect(HI_HOME.steps.items).toHaveLength(STEPS.items.length);
    expect(HI_PILOT.metrics).toHaveLength(PILOT.metrics.length);
    expect(HI_PILOT.cta.href).toBe(PILOT.cta.href);
    expect(HI_PRICING.includes).toHaveLength(PRICING.includes.length);
    expect(HI_PRICING.faq).toHaveLength(PRICING.faq.length);
    expect(HI_PRICING.compare.columns).toHaveLength(PRICING.compare.columns.length);
    expect(HI_PRICING.compare.rows).toHaveLength(PRICING.compare.rows.length);
  });

  it("gives every comparison row three cells, as the table has three answers", () => {
    for (const r of HI_PRICING.compare.rows) expect(r.cells).toHaveLength(3);
  });

  it("has no empty text anywhere", () => {
    for (const s of strings([HI_CTA, HI_HOME, HI_PILOT, HI_PRICING, HI_DOWNLOAD, HI_CONTACT])) expect(s.trim()).not.toBe("");
  });

  it("states no price outside the pricing FAQ: the pilot is free and a fee is agreed in writing", () => {
    for (const s of strings([HI_HOME, HI_PILOT, { ...HI_PRICING, faq: [] }, HI_CTA])) expect(s).not.toMatch(/₹|\bRs\.?\s?\d|रुपये|रु\.|\d{3,}/);
  });

  it("keeps every link on a Hindi page or a page that stays English only", () => {
    expect(HI_CTA.download.href).toBe("/hi/download");
    expect(HI_CTA.home.href).toBe("/hi");
    expect(HI_CTA.demo.href).toBe("/demo");
  });
});
