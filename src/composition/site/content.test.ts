import { describe, expect, it } from "vitest";
import {
  APP_LINKS,
  HARD_PARTS,
  HOW_IT_WORKS,
  METHOD_POINTS,
  PRICING_PLANS,
  PRICING_PRINCIPLES,
  SIMULATION_DETAILS,
  SITE_NAV,
  WHAT_THIS_BUILD_IS,
} from "./content";

const allCopy = (): string =>
  [
    ...HARD_PARTS.flatMap((p) => [p.headline, p.claim, p.body, p.mechanism]),
    ...HOW_IT_WORKS.map((s) => s.body),
    ...WHAT_THIS_BUILD_IS.map((c) => c.body),
    ...METHOD_POINTS.flatMap((m) => [m.rule, m.why]),
    ...SIMULATION_DETAILS.map((d) => d.note),
    ...PRICING_PLANS.flatMap((p) => [p.forWhom, p.editionLine, ...p.includes]),
    ...PRICING_PRINCIPLES.map((c) => c.body),
  ].join(" ");

describe("site copy", () => {
  it("covers all four hard parts, in the order the argument needs them", () => {
    expect(HARD_PARTS.map((p) => p.id)).toEqual(["rights", "instrument", "channel", "waterfall"]);
  });

  it("walks gates, forecast, production, money", () => {
    expect(HOW_IT_WORKS.map((s) => s.id)).toEqual(["gates", "forecast", "production", "money"]);
  });

  it("states the settlement order with the affiliate on the net, never on the gross", () => {
    const waterfall = HARD_PARTS.find((p) => p.id === "waterfall");
    expect(waterfall?.body).toContain("affiliate is paid on the net, not on the gross");
    expect(waterfall?.body).toContain("post-affiliate remainder");
  });

  it("mentions risk-adjusted only to deny that such a number exists", () => {
    for (const point of METHOD_POINTS) {
      const text = `${point.rule} ${point.why}`;
      if (!text.includes("risk-adjusted")) continue;
      expect(text).toMatch(/no risk-adjusted P50|not risk-adjusted/);
    }
  });

  it("says prospects rank by expected contribution and committed editions by P50", () => {
    const ranking = METHOD_POINTS.find((m) => m.id === "ranking");
    expect(ranking?.rule).toContain("expected contribution");
    expect(ranking?.rule).toContain("P50");
    expect(ranking?.why).toContain("below 0.5");
  });

  it("refuses to claim an accuracy or a calibration anywhere", () => {
    const copy = allCopy();
    expect(copy).not.toMatch(/\baccurate\b/i);
    expect(copy).toContain("Synthetic history cannot validate a model");
  });

  it("never promises a purchase on the pricing page", () => {
    const copy = [
      ...PRICING_PLANS.flatMap((p) => [p.name, p.forWhom, p.price, p.unit, p.editionLine, ...p.includes]),
      ...PRICING_PRINCIPLES.flatMap((c) => [c.headline, c.body]),
    ].join(" ");
    expect(copy).not.toMatch(/\b(buy now|checkout|start free trial|sign up)\b/i);
  });

  it("gives rights holders and partners free read-only seats on every plan", () => {
    expect(PRICING_PRINCIPLES[0]?.body).toContain("free and unlimited on every plan");
    expect(PRICING_PLANS[0]?.includes.some((i) => i.includes("Free read-only seats"))).toBe(true);
  });

  it("links into the console, the rule provenance page and the exports page", () => {
    expect(APP_LINKS.map((l) => l.href)).toEqual(["/opportunities", "/rules", "/exports"]);
  });

  it("navigates only the three public routes this agent owns", () => {
    expect(SITE_NAV.map((l) => l.href)).toEqual(["/", "/methodology", "/pricing"]);
  });

  it("describes the simulation as seeded, disjoint-funnel and competing-risk", () => {
    const notes = SIMULATION_DETAILS.map((d) => `${d.value} ${d.note}`).join(" ");
    expect(notes).toContain("same seed reproduces the same run");
    expect(notes).toContain("double-counts the same uncertainty");
    expect(notes).toContain("NOT refunded");
  });
});
