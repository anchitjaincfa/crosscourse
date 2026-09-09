/**
 * Tier × channel: the coupling, and the provenance that must travel with it.
 *
 * These tests exist because the coupling is the product's sharpest claim. If the
 * matrix ever renders "eligible" for an AI dub into the Udemy Subscriptions
 * Programme, the operator has been told they may sell something the channel will
 * reject — and if it renders an `inferred` rule without saying so, they have been
 * handed an assumption dressed as policy.
 */
import { describe, expect, it } from "vitest";
import { PRODUCTION_TIERS, isoDate } from "@/contracts";
import {
  CHANNELS,
  channelRuleOn,
  channelsAcceptingTier,
  eligibilityCell,
  eligibilityMatrix,
  hasUncertainRule,
  tiersAcceptedByChannel,
} from "./eligibility";

const ON = isoDate("2026-09-08");

describe("the matrix", () => {
  it("covers every tier against every channel, exactly once", () => {
    const matrix = eligibilityMatrix("ai_dub", "hotmart_marketplace", ON);
    expect(matrix.cells).toHaveLength(PRODUCTION_TIERS.length * CHANNELS.length);
    const keys = new Set(matrix.cells.map((c) => `${c.tier}|${c.channel}`));
    expect(keys.size).toBe(matrix.cells.length);
  });

  it("marks exactly one cell as the edition's current pair", () => {
    const matrix = eligibilityMatrix("ai_dub", "hotmart_marketplace", ON);
    const current = matrix.cells.filter((c) => c.current);
    expect(current).toHaveLength(1);
    expect(current[0]?.tier).toBe("ai_dub");
    expect(current[0]?.channel).toBe("hotmart_marketplace");
    expect(matrix.current).toBe(current[0]);
  });

  it("derives its channel list from the contract's own label map", () => {
    expect(CHANNELS).toContain("udemy_subscriptions");
    expect(CHANNELS).toContain("hotmart_marketplace");
    expect(CHANNELS).toContain("udemy_marketplace");
    expect(CHANNELS).toContain("direct");
  });
});

describe("the Udemy Subscriptions Programme rejects a dub", () => {
  it("refuses subtitles and ai_dub, accepts localized_assets and native_record", () => {
    const matrix = eligibilityMatrix("ai_dub", "udemy_subscriptions", ON);
    const accepted = tiersAcceptedByChannel(matrix, "udemy_subscriptions").map((c) => c.tier);
    expect(accepted).toEqual(["localized_assets", "native_record"]);

    const dub = matrix.cells.find(
      (c) => c.tier === "ai_dub" && c.channel === "udemy_subscriptions",
    );
    expect(dub?.eligible).toBe(false);
    expect(dub?.reasonCode).toBe("CHANNEL_TIER_REJECTED");
  });

  it("carries the programme's declared requirements onto the cell", () => {
    const cell = eligibilityCell("localized_assets", "udemy_subscriptions", ON, false);
    expect(cell.eligible).toBe(true);
    expect(cell.requirements.length).toBeGreaterThan(0);
    expect(cell.requirements.join(" ")).toMatch(/fluent or native/i);
  });

  it("carries the rule source, with its asOf date and verification status", () => {
    const cell = eligibilityCell("ai_dub", "udemy_subscriptions", ON, false);
    expect(cell.source?.status).toBe("verified");
    expect(cell.source?.asOf).toBe("2026-09-08");
    expect(cell.source?.url).toMatch(/^https:\/\//);
  });
});

describe("Hotmart accepts every tier — as an inferred absence of a restriction", () => {
  it("accepts all four tiers", () => {
    const matrix = eligibilityMatrix("ai_dub", "hotmart_marketplace", ON);
    const accepted = tiersAcceptedByChannel(matrix, "hotmart_marketplace").map((c) => c.tier);
    expect(accepted).toEqual([...PRODUCTION_TIERS]);
  });

  it("says on its face that the row is inferred, not published policy", () => {
    const cell = eligibilityCell("ai_dub", "hotmart_marketplace", ON, false);
    expect(cell.source?.status).toBe("inferred");
    expect(hasUncertainRule(eligibilityMatrix("ai_dub", "hotmart_marketplace", ON))).toBe(true);
  });
});

describe("a channel with no rule on file", () => {
  it("is not eligible, and says why — 'no idea' is not 'yes'", () => {
    for (const tier of PRODUCTION_TIERS) {
      const cell = eligibilityCell(tier, "udemy_marketplace", ON, false);
      expect(cell.eligible).toBe(false);
      expect(cell.reasonCode).toBe("CHANNEL_NO_RULE");
      expect(cell.source).toBeUndefined();
      expect(cell.ruleId).toBeUndefined();
    }
    expect(channelRuleOn("direct", ON)).toBeUndefined();
  });
});

describe("the operator's two questions", () => {
  it("answers 'which channels take my tier'", () => {
    const matrix = eligibilityMatrix("ai_dub", "hotmart_marketplace", ON);
    const channels = channelsAcceptingTier(matrix, "ai_dub").map((c) => c.channel);
    expect(channels).toEqual(["hotmart_marketplace"]);
  });

  it("answers 'which tiers does my channel take'", () => {
    const matrix = eligibilityMatrix("subtitles", "udemy_subscriptions", ON);
    expect(matrix.current.eligible).toBe(false);
    expect(tiersAcceptedByChannel(matrix, "udemy_subscriptions")).toHaveLength(2);
  });
});
