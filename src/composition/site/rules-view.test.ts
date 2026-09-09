import { describe, expect, it } from "vitest";
import {
  IMPORT_NEVER_FAILS_CLOSED,
  QUOTING_FAILS_CLOSED,
  isUncertain,
  ruleProvenanceView,
} from "./rules-view";

describe("ruleProvenanceView", () => {
  const view = ruleProvenanceView();

  it("exposes every rule row on file with its dimensions and effective window", () => {
    expect(view.settlement.length).toBeGreaterThan(0);
    expect(view.channels.length).toBeGreaterThan(0);
    for (const row of view.settlement) {
      expect(row.dimensions.map((d) => d.label)).toEqual([
        "Platform",
        "Product type",
        "Producer country",
        "Buyer country",
        "Currency",
        "Payment method",
      ]);
      expect(row.effectiveFrom).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("renders an open-ended rule as open rather than as a blank cell", () => {
    expect(view.settlement.some((r) => r.effectiveTo === "open")).toBe(true);
  });

  it("gives every row a source URL, an as-of date and a verification status", () => {
    for (const row of [...view.settlement, ...view.channels]) {
      expect(row.source.url).toMatch(/^https:\/\//);
      expect(row.source.asOf).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(["verified", "unverified", "inferred"]).toContain(row.source.status);
    }
  });

  it("flags anything not read off published policy as uncertain", () => {
    expect(isUncertain("verified")).toBe(false);
    expect(isUncertain("unverified")).toBe(true);
    expect(isUncertain("inferred")).toBe(true);
    for (const row of [...view.settlement, ...view.channels]) {
      expect(row.uncertain).toBe(row.source.status !== "verified");
    }
  });

  it("actually carries uncertain rows, so the label is not decorative", () => {
    expect(view.counts.unverified + view.counts.inferred).toBeGreaterThan(0);
    expect(view.counts.verified).toBeGreaterThan(0);
  });

  it("splits accepted from rejected tiers, so the tier-channel coupling is visible", () => {
    const subs = view.channels.find((c) => c.channel === "udemy_subscriptions");
    expect(subs).toBeDefined();
    expect(subs?.acceptedTiers.map((t) => t.tier)).toEqual(["localized_assets", "native_record"]);
    expect(subs?.rejectedTiers.map((t) => t.tier)).toEqual(["subtitles", "ai_dub"]);
    expect(subs?.requirements.length).toBeGreaterThan(0);
  });

  it("names the channels that have no rule on file rather than implying they are permitted", () => {
    expect(view.channelsWithoutRule.map((c) => c.channel)).toContain("udemy_marketplace");
  });

  it("keeps the two fail-closed rules the right way round", () => {
    expect(QUOTING_FAILS_CLOSED).toContain("no quote at all");
    expect(IMPORT_NEVER_FAILS_CLOSED).toContain("unvalidated and is still accepted");
    expect(IMPORT_NEVER_FAILS_CLOSED).toContain("never reject an authoritative transaction");
  });
});
