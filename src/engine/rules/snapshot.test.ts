/**
 * Rule resolution: exact dimensions, half-open effective dating, and the two
 * doors — fail-closed for quoting, fail-open for ingestion.
 */
import { describe, expect, it } from "vitest";
import { canonical, isoDate, isoInstant, toMinor } from "@/contracts";
import type { PlatformRuleSnapshot, SaleFacts } from "@/contracts";
import {
  DEFAULT_RULE_SNAPSHOT,
  HOTMART_FEE_CHANGE_DATE,
  HOTMART_US_BR_USD_CARD_FROM_20260921,
  HOTMART_US_BR_USD_CARD_PRE_20260921,
  NoRuleError,
  isEffectiveOn,
  quoteSettlement,
  resolveChannelEligibility,
  resolveExact,
  tryResolve,
} from "@/engine/rules";
import type { SettlementDimensions } from "@/engine/rules";

const FACTS = canonical.CANONICAL_SALE_FACTS;

const DIMENSIONS: SettlementDimensions = {
  platform: "hotmart",
  productType: "digital_course",
  producerCountry: "US",
  buyerCountry: "BR",
  currency: "USD",
  paymentMethod: "card",
};

describe("resolveExact", () => {
  it("matches all six dimensions", () => {
    expect(resolveExact(DEFAULT_RULE_SNAPSHOT, DIMENSIONS, FACTS.occurredAt).platform).toBe(
      "hotmart",
    );
    const wrong: readonly Partial<SettlementDimensions>[] = [
      { platform: "udemy" },
      { producerCountry: "GB" },
      { buyerCountry: "AR" },
      { currency: "BRL" },
      { paymentMethod: "boleto" },
    ];
    for (const patch of wrong) {
      expect(() =>
        resolveExact(DEFAULT_RULE_SNAPSHOT, { ...DIMENSIONS, ...patch }, FACTS.occurredAt),
      ).toThrow(NoRuleError);
    }
  });

  it("carries the NO_RULE refusal code", () => {
    try {
      resolveExact(DEFAULT_RULE_SNAPSHOT, { ...DIMENSIONS, buyerCountry: "AR" }, FACTS.occurredAt);
      expect.unreachable("resolveExact must fail closed");
    } catch (error) {
      expect(error).toBeInstanceOf(NoRuleError);
      expect((error as NoRuleError).reasonCode).toBe("NO_RULE");
    }
  });

  it("throws on ambiguous overlapping rows rather than picking by array order", () => {
    const ambiguous: PlatformRuleSnapshot = {
      ...DEFAULT_RULE_SNAPSHOT,
      settlement: [
        HOTMART_US_BR_USD_CARD_FROM_20260921,
        { ...HOTMART_US_BR_USD_CARD_FROM_20260921, id: HOTMART_US_BR_USD_CARD_PRE_20260921.id },
      ],
    };
    expect(() => resolveExact(ambiguous, DIMENSIONS, FACTS.occurredAt)).toThrow(/ambiguous/);
  });
});

describe("effective dating", () => {
  it("is half-open: from is inclusive, to is exclusive", () => {
    const rule = HOTMART_US_BR_USD_CARD_PRE_20260921;
    expect(isEffectiveOn(rule, isoDate("2024-01-01"))).toBe(true);
    expect(isEffectiveOn(rule, isoDate("2026-09-20"))).toBe(true);
    expect(isEffectiveOn(rule, HOTMART_FEE_CHANGE_DATE)).toBe(false);
    expect(isEffectiveOn(rule, isoDate("2023-12-31"))).toBe(false);
  });

  it("resolves the pre-change row for a sale before 2026-09-21", () => {
    const rule = resolveExact(DEFAULT_RULE_SNAPSHOT, DIMENSIONS, isoInstant("2026-09-20T23:59:59.999Z"));
    expect(rule.id).toBe(HOTMART_US_BR_USD_CARD_PRE_20260921.id);
    expect(rule.preCommissionFees.map((f) => toMinor(f.fixed))).toEqual([0n, 50n]);
  });

  it("resolves the post-change row from 2026-09-21 onward, including the day itself", () => {
    const onTheDay = resolveExact(
      DEFAULT_RULE_SNAPSHOT,
      DIMENSIONS,
      isoInstant("2026-09-21T00:00:00.000Z"),
    );
    expect(onTheDay.id).toBe(HOTMART_US_BR_USD_CARD_FROM_20260921.id);
    expect(onTheDay.preCommissionFees.map((f) => toMinor(f.fixed))).toEqual([0n, 100n]);

    const later = resolveExact(DEFAULT_RULE_SNAPSHOT, DIMENSIONS, FACTS.occurredAt);
    expect(later.id).toBe(HOTMART_US_BR_USD_CARD_FROM_20260921.id);
  });

  it("changes the quoted fixed fee across the boundary", () => {
    const before: SaleFacts = { ...FACTS, occurredAt: isoInstant("2026-09-20T12:00:00.000Z") };
    const beforeQuote = quoteSettlement(before, DEFAULT_RULE_SNAPSHOT);
    const fixedBefore = beforeQuote.lines.find((l) => l.code === "hotmart_fixed");
    expect(toMinor(fixedBefore?.amount ?? { currency: "USD", minor: "0" })).toBe(50n);
    // 10000 - 990 - 50 = 8960
    expect(toMinor(beforeQuote.net)).toBe(8_960n);

    const afterQuote = quoteSettlement(FACTS, DEFAULT_RULE_SNAPSHOT);
    const fixedAfter = afterQuote.lines.find((l) => l.code === "hotmart_fixed");
    expect(toMinor(fixedAfter?.amount ?? { currency: "USD", minor: "0" })).toBe(100n);
    expect(toMinor(afterQuote.net)).toBe(canonical.CANONICAL_NET_MINOR);
  });
});

describe("tryResolve — the ingestion door", () => {
  it("returns the rule when one exists", () => {
    expect(tryResolve(DEFAULT_RULE_SNAPSHOT, DIMENSIONS, FACTS.occurredAt)?.id).toBe(
      HOTMART_US_BR_USD_CARD_FROM_20260921.id,
    );
  });

  it("returns null instead of throwing when none does", () => {
    expect(
      tryResolve(DEFAULT_RULE_SNAPSHOT, { ...DIMENSIONS, buyerCountry: "AR" }, FACTS.occurredAt),
    ).toBeNull();
    expect(
      tryResolve(DEFAULT_RULE_SNAPSHOT, DIMENSIONS, isoInstant("2020-01-01T00:00:00.000Z")),
    ).toBeNull();
  });

  it("returns null rather than throwing on a malformed date from an import file", () => {
    const malformed = "not-a-date" as unknown as SaleFacts["occurredAt"];
    expect(tryResolve(DEFAULT_RULE_SNAPSHOT, DIMENSIONS, malformed)).toBeNull();
  });
});

describe("resolveChannelEligibility", () => {
  const on = isoDate("2026-10-01");

  it("holds the canonical channel matrix exactly", () => {
    for (const row of canonical.CANONICAL_CHANNEL_MATRIX) {
      const result = resolveChannelEligibility(DEFAULT_RULE_SNAPSHOT, row.channel, row.tier, on);
      expect({ channel: row.channel, tier: row.tier, eligible: result.eligible }).toEqual({
        channel: row.channel,
        tier: row.tier,
        eligible: row.eligible,
      });
      expect(result.reasonCode).toBe(row.eligible ? "CHANNEL_OK" : "CHANNEL_TIER_REJECTED");
    }
  });

  it("rejects subtitles on the Udemy Subscriptions Program too", () => {
    const result = resolveChannelEligibility(
      DEFAULT_RULE_SNAPSHOT,
      "udemy_subscriptions",
      "subtitles",
      on,
    );
    expect(result.eligible).toBe(false);
    expect(result.reasonCode).toBe("CHANNEL_TIER_REJECTED");
    expect(result.requirements.length).toBeGreaterThan(0);
  });

  it("accepts localized_assets on the Udemy Subscriptions Program", () => {
    const result = resolveChannelEligibility(
      DEFAULT_RULE_SNAPSHOT,
      "udemy_subscriptions",
      "localized_assets",
      on,
    );
    expect(result.eligible).toBe(true);
    expect(result.reasonCode).toBe("CHANNEL_OK");
  });

  it("treats 'no rule on file' as not eligible, with its own reason code", () => {
    for (const channel of ["udemy_marketplace", "direct"] as const) {
      const result = resolveChannelEligibility(DEFAULT_RULE_SNAPSHOT, channel, "native_record", on);
      expect(result.eligible).toBe(false);
      expect(result.reasonCode).toBe("CHANNEL_NO_RULE");
      expect(result.ruleId).toBeUndefined();
    }
  });

  it("never throws on a malformed date", () => {
    const malformed = "nope" as unknown as typeof on;
    const result = resolveChannelEligibility(
      DEFAULT_RULE_SNAPSHOT,
      "hotmart_marketplace",
      "ai_dub",
      malformed,
    );
    expect(result.reasonCode).toBe("CHANNEL_NO_RULE");
  });
});
