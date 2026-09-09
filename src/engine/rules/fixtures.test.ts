/**
 * Fixture hygiene.
 *
 * These tests do not check that the numbers are *true* — no test can do that.
 * They check that the fixture is HONEST about which numbers are verified, that
 * every row cites a source, and that the effective-dated rows form a clean,
 * gapless, non-overlapping schedule. A rule row with an invented citation is
 * worse than no rule row at all.
 */
import { describe, expect, it } from "vitest";
import { PPM_ONE, toMinor } from "@/contracts";
import {
  DEFAULT_RULE_SNAPSHOT,
  HOTMART_FEE_CHANGE_DATE,
  HOTMART_US_BR_USD_CARD_FROM_20260921,
  HOTMART_US_BR_USD_CARD_PRE_20260921,
  UDEMY_SUBSCRIPTIONS_ELIGIBILITY,
} from "@/engine/rules";

describe("rule sources", () => {
  const rows = [
    ...DEFAULT_RULE_SNAPSHOT.settlement.map((r) => ({ id: r.id, source: r.source })),
    ...DEFAULT_RULE_SNAPSHOT.channelEligibility.map((r) => ({ id: r.id, source: r.source })),
  ];

  it("gives every row a real https URL, an asOf date and a verification status", () => {
    expect(rows.length).toBe(4);
    for (const row of rows) {
      expect(row.source.url.startsWith("https://")).toBe(true);
      expect(row.source.asOf).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(["verified", "unverified", "inferred"]).toContain(row.source.status);
    }
  });

  it("explains itself wherever it is not verified", () => {
    for (const row of rows) {
      if (row.source.status !== "verified") {
        expect(row.source.note ?? "").not.toBe("");
      }
    }
  });

  /**
   * The post-2026-09-21 fixed fee is the one number in this build that comes
   * from an announcement rather than from observed behaviour. It must stay
   * flagged: quietly promoting it to `verified` is exactly the drift the
   * verification field exists to prevent.
   */
  it("keeps the post-2026-09-21 Hotmart fee marked unverified", () => {
    expect(HOTMART_US_BR_USD_CARD_FROM_20260921.source.status).toBe("unverified");
    expect(HOTMART_US_BR_USD_CARD_FROM_20260921.source.note).toMatch(/1\.00/);
  });
});

describe("the Hotmart settlement schedule", () => {
  const before = HOTMART_US_BR_USD_CARD_PRE_20260921;
  const after = HOTMART_US_BR_USD_CARD_FROM_20260921;

  it("is a gapless, non-overlapping schedule across the fee change", () => {
    expect(before.effectiveTo).toBe(HOTMART_FEE_CHANGE_DATE);
    expect(after.effectiveFrom).toBe(HOTMART_FEE_CHANGE_DATE);
    expect(after.effectiveTo).toBeUndefined();
  });

  it("changes only the fixed fee, not the 9.9% rate", () => {
    expect(before.preCommissionFees.map((f) => f.ratePpm)).toEqual([99_000, 0]);
    expect(after.preCommissionFees.map((f) => f.ratePpm)).toEqual([99_000, 0]);
    expect(before.preCommissionFees.map((f) => toMinor(f.fixed))).toEqual([0n, 50n]);
    expect(after.preCommissionFees.map((f) => toMinor(f.fixed))).toEqual([0n, 100n]);
  });

  it("uses the codes the canonical fixture names", () => {
    for (const rule of [before, after]) {
      expect(rule.preCommissionFees.map((f) => f.code)).toEqual(["hotmart_rate", "hotmart_fixed"]);
      expect(rule.rounding).toBe("half_up");
      expect(rule.currency).toBe("USD");
      expect(rule.affiliateRatePpm).toBeLessThanOrEqual(PPM_ONE);
    }
  });
});

describe("Udemy Subscriptions Program eligibility", () => {
  it("rejects caption- and dub-only editions and accepts fully localized ones", () => {
    expect([...UDEMY_SUBSCRIPTIONS_ELIGIBILITY.acceptedTiers].sort()).toEqual([
      "localized_assets",
      "native_record",
    ]);
    expect(UDEMY_SUBSCRIPTIONS_ELIGIBILITY.acceptedTiers).not.toContain("subtitles");
    expect(UDEMY_SUBSCRIPTIONS_ELIGIBILITY.acceptedTiers).not.toContain("ai_dub");
  });

  it("records the programme's declared requirements, including the fluent instructor", () => {
    const joined = UDEMY_SUBSCRIPTIONS_ELIGIBILITY.requirements.join(" ").toLowerCase();
    expect(joined).toContain("fluent");
    expect(joined).toContain("localized");
  });

  it("is scoped to the Subscriptions Program, not Udemy publishing generally", () => {
    expect(UDEMY_SUBSCRIPTIONS_ELIGIBILITY.channel).toBe("udemy_subscriptions");
    expect(
      DEFAULT_RULE_SNAPSHOT.channelEligibility.some((r) => r.channel === "udemy_marketplace"),
    ).toBe(false);
  });
});
