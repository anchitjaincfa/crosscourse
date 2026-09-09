/**
 * The settlement seam, tested against the CANONICAL LIFECYCLE FIXTURE.
 *
 * The fixture is immutable. If a test here disagrees with it, the code is
 * wrong — never the fixture.
 */
import { describe, expect, it } from "vitest";
import { asId, canonical, isoInstant, money, toMinor } from "@/contracts";
import type { LedgerEventId, SaleFacts, SettlementLine } from "@/contracts";
import { roundByRule } from "@/engine/money";
import {
  DEFAULT_RULE_SNAPSHOT,
  HOTMART_US_BR_USD_CARD_FROM_20260921,
  NoRuleError,
  PRODUCER_PARTY_ID,
  quoteSettlement,
  quoteUnderRule,
  reconcileImportedSale,
  tryResolve,
  validateReportedSettlement,
} from "@/engine/rules";
import type { ReportedSettlement, SettlementDimensions } from "@/engine/rules";

const FACTS = canonical.CANONICAL_SALE_FACTS;
const EVENT_ID: LedgerEventId = asId<"LedgerEvent">("evt_canonical_sale");

const dimensionsOf = (facts: SaleFacts): SettlementDimensions => ({
  platform: facts.platform,
  productType: facts.productType,
  producerCountry: facts.producerCountry,
  buyerCountry: facts.buyerCountry,
  currency: facts.currency,
  paymentMethod: facts.paymentMethod,
});

const asPlain = (lines: readonly SettlementLine[]) =>
  lines.map((l) => ({
    kind: l.kind,
    code: l.code,
    ...(l.partyId === undefined ? {} : { partyId: l.partyId }),
    amount: Number(toMinor(l.amount)),
  }));

describe("quoteSettlement — the canonical sale", () => {
  const quote = quoteSettlement(FACTS, DEFAULT_RULE_SNAPSHOT);

  it("produces exactly the canonical lines, in order", () => {
    expect(asPlain(quote.lines)).toEqual(
      canonical.CANONICAL_SETTLEMENT_LINES.map((l) => ({
        kind: l.kind,
        code: l.code,
        ...("partyId" in l ? { partyId: l.partyId } : {}),
        amount: l.amount,
      })),
    );
  });

  it("conserves the gross exactly", () => {
    const sum = quote.lines.reduce((acc, l) => acc + toMinor(l.amount), 0n);
    expect(sum).toBe(canonical.CANONICAL_GROSS_MINOR);
    expect(toMinor(quote.gross)).toBe(canonical.CANONICAL_GROSS_MINOR);
    expect(toMinor(quote.net)).toBe(canonical.CANONICAL_NET_MINOR);
  });

  it("stamps the resolved rule, which is the post-2026-09-21 Hotmart row", () => {
    expect(quote.ruleSnapshotId).toBe(HOTMART_US_BR_USD_CARD_FROM_20260921.id);
  });

  it("pays the operator the co-producer share the fixture expects", () => {
    const coProducer = quote.lines.find((l) => l.kind === "co_producer");
    expect(coProducer).toBeDefined();
    expect(toMinor(coProducer?.amount ?? money(0))).toBe(
      canonical.CANONICAL_OPERATOR_RECEIPT_MINOR,
    );
  });

  /**
   * THE BUG THIS SEAM EXISTS TO PREVENT.
   *
   * The affiliate is paid on the post-fee NET (8910), not on the gross (10000).
   * 40% of the net is 3564; 40% of the gross would be 4000. A quote that pays
   * 4000 misstates the remainder, the co-producer share and the producer
   * residual, and every statement built on them.
   */
  it("pays the affiliate 3564 on the NET, never 4000 on the gross", () => {
    const affiliate = quote.lines.find((l) => l.kind === "affiliate");
    expect(affiliate).toBeDefined();
    const paid = toMinor(affiliate?.amount ?? money(0));

    const onNet = roundByRule(canonical.CANONICAL_NET_MINOR, 400_000, "half_up");
    const onGross = roundByRule(canonical.CANONICAL_GROSS_MINOR, 400_000, "half_up");
    expect(onNet).toBe(3_564n);
    expect(onGross).toBe(4_000n);

    expect(paid).toBe(3_564n);
    expect(paid).not.toBe(onGross);
  });

  it("names the producer as the residual holder and gives it every rounding difference", () => {
    const producer = quote.lines.find((l) => l.kind === "producer");
    expect(producer?.partyId).toBe(PRODUCER_PARTY_ID);
    expect(producer?.code).toBe("producer_residual");
    expect(toMinor(producer?.amount ?? money(0))).toBe(2_138n);
  });
});

describe("quoteSettlement — behaviour under stress", () => {
  it("fails closed on an unknown dimension combination", () => {
    const facts: SaleFacts = { ...FACTS, buyerCountry: "AR" };
    expect(() => quoteSettlement(facts, DEFAULT_RULE_SNAPSHOT)).toThrow(NoRuleError);
    expect(() => quoteSettlement(facts, DEFAULT_RULE_SNAPSHOT)).toThrow(/No platform rule/);
  });

  it("omits the affiliate line entirely when no affiliate drove the sale", () => {
    const facts: SaleFacts = { ...FACTS, affiliate: undefined };
    const quote = quoteSettlement(facts, DEFAULT_RULE_SNAPSHOT);
    expect(quote.lines.some((l) => l.kind === "affiliate")).toBe(false);
    // Net unchanged; the co-producer now takes 60% of the whole net.
    expect(toMinor(quote.net)).toBe(8_910n);
    const coProducer = quote.lines.find((l) => l.kind === "co_producer");
    expect(toMinor(coProducer?.amount ?? money(0))).toBe(roundByRule(8_910n, 600_000, "half_up"));
    const sum = quote.lines.reduce((acc, l) => acc + toMinor(l.amount), 0n);
    expect(sum).toBe(10_000n);
  });

  it("gives the producer everything when there are no co-producers", () => {
    const facts: SaleFacts = { ...FACTS, coProducers: [] };
    const quote = quoteSettlement(facts, DEFAULT_RULE_SNAPSHOT);
    const producer = quote.lines.find((l) => l.kind === "producer");
    expect(toMinor(producer?.amount ?? money(0))).toBe(8_910n - 3_564n);
  });

  it("refuses co-producer rates totalling more than 100%", () => {
    const facts: SaleFacts = {
      ...FACTS,
      coProducers: [
        { partyId: "pty_a", ratePpm: 600_000 },
        { partyId: "pty_b", ratePpm: 600_000 },
      ],
    };
    expect(() => quoteSettlement(facts, DEFAULT_RULE_SNAPSHOT)).toThrow(/exceeds 100%/);
  });

  it("applies the fixed fee only above its minimum gross", () => {
    // Gross 50 is below the fixed fee's minGross of 500, so only the 9.9% rate
    // component applies and there is no hotmart_fixed line at all.
    const small = quoteSettlement({ ...FACTS, gross: money(50) }, DEFAULT_RULE_SNAPSHOT);
    expect(small.lines.some((l) => l.code === "hotmart_fixed")).toBe(false);
    expect(toMinor(small.net)).toBe(50n - roundByRule(50n, 99_000, "half_up"));

    // At the threshold it applies.
    const atThreshold = quoteSettlement({ ...FACTS, gross: money(500) }, DEFAULT_RULE_SNAPSHOT);
    expect(atThreshold.lines.some((l) => l.code === "hotmart_fixed")).toBe(true);
    expect(toMinor(atThreshold.net)).toBe(500n - roundByRule(500n, 99_000, "half_up") - 100n);
  });

  it("throws on a negative net instead of clamping it to zero", () => {
    const punitive = {
      ...HOTMART_US_BR_USD_CARD_FROM_20260921,
      preCommissionFees: [
        {
          code: "hotmart_fixed",
          label: "Absurd fixed fee",
          ratePpm: 0,
          fixed: money(50_000),
          paymentMethods: [],
        },
      ],
    };
    expect(() => quoteUnderRule(FACTS, punitive)).toThrow(/exceed gross/);
    // And specifically NOT a zero-net quote pretending everything is fine.
    expect(() => quoteUnderRule(FACTS, punitive)).not.toThrow(/non-conserving/);
  });

  it("filters a fee by payment method", () => {
    const boletoOnly = {
      ...HOTMART_US_BR_USD_CARD_FROM_20260921,
      preCommissionFees: [
        ...HOTMART_US_BR_USD_CARD_FROM_20260921.preCommissionFees,
        {
          code: "hotmart_boleto_surcharge",
          label: "Boleto surcharge",
          ratePpm: 0,
          fixed: money(250),
          paymentMethods: ["boleto"],
        },
      ],
    };
    // The canonical sale is on card, so the boleto-only fee must not appear.
    const quote = quoteUnderRule(FACTS, boletoOnly);
    expect(quote.lines.some((l) => l.code === "hotmart_boleto_surcharge")).toBe(false);
    expect(toMinor(quote.net)).toBe(8_910n);
  });

  it("conserves for a three-way co-producer split with awkward rounding", () => {
    const facts: SaleFacts = {
      ...FACTS,
      gross: money(9_999),
      coProducers: [
        { partyId: "pty_a", ratePpm: 300_000 },
        { partyId: "pty_b", ratePpm: 200_000 },
        { partyId: "pty_c", ratePpm: 100_000 },
      ],
    };
    const quote = quoteSettlement(facts, DEFAULT_RULE_SNAPSHOT);
    const sum = quote.lines.reduce((acc, l) => acc + toMinor(l.amount), 0n);
    expect(sum).toBe(9_999n);
    expect(asPlain(quote.lines).map((l) => l.amount)).toEqual([990, 100, 3564, 1604, 1069, 535, 2137]);
  });

  it("refuses to over-allocate a remainder that rounds badly, rather than overpaying", () => {
    // Three equal thirds of 5345 each round half-up to 1782, which is 5346 —
    // one unit more than exists. The seam throws; it does not quietly pay it
    // out of the producer's residual.
    const facts: SaleFacts = {
      ...FACTS,
      gross: money(9_999),
      coProducers: [
        { partyId: "pty_a", ratePpm: 333_333 },
        { partyId: "pty_b", ratePpm: 333_333 },
        { partyId: "pty_c", ratePpm: 333_334 },
      ],
    };
    expect(() => quoteSettlement(facts, DEFAULT_RULE_SNAPSHOT)).toThrow(/overdrew/);
  });
});

/* ------------------------------------------------------------ ingestion */

const reportedFromQuote = (
  lines: readonly SettlementLine[],
  overrides: Partial<ReportedSettlement> = {},
): ReportedSettlement => ({
  eventId: EVENT_ID,
  occurredAt: FACTS.occurredAt,
  importedAt: isoInstant("2026-10-03T00:00:00.000Z"),
  gross: FACTS.gross,
  lines,
  ...overrides,
});

describe("validateReportedSettlement — the import path", () => {
  const quote = quoteSettlement(FACTS, DEFAULT_RULE_SNAPSHOT);

  it("matches an identical report", () => {
    const result = validateReportedSettlement(reportedFromQuote(quote.lines), quote);
    expect(result.status).toBe("matched");
    expect(result.reasonCode).toBe("MATCHED");
    expect(toMinor(result.reportedNet)).toBe(8_910n);
    expect(result.ageDays).toBe(1);
  });

  it("reports a variance when the reported net differs", () => {
    const lines = quote.lines.map((l) =>
      l.code === "hotmart_fixed" ? { ...l, amount: money(150) } : l,
    );
    const result = validateReportedSettlement(reportedFromQuote(lines), quote);
    expect(result.status).toBe("variance");
    expect(result.reasonCode).toBe("VARIANCE_AMOUNT");
    expect(toMinor(result.variance ?? money(0))).toBe(-50n);
  });

  it("reports a line variance when the net agrees but the structure does not", () => {
    const lines = quote.lines.map((l) =>
      l.kind === "affiliate" ? { ...l, partyId: "pty_someone_else" } : l,
    );
    const result = validateReportedSettlement(reportedFromQuote(lines), quote);
    expect(result.status).toBe("variance");
    expect(result.reasonCode).toBe("VARIANCE_LINES");
  });

  it("is unvalidated — never thrown — when no rule resolved", () => {
    const result = validateReportedSettlement(reportedFromQuote(quote.lines), null);
    expect(result.status).toBe("unvalidated");
    expect(result.reasonCode).toBe("UNVALIDATED_NO_RULE");
    expect(toMinor(result.reportedNet)).toBe(8_910n);
  });

  it("is unvalidated when the row carries neither lines nor a net", () => {
    const result = validateReportedSettlement(reportedFromQuote([]), quote);
    expect(result.status).toBe("unvalidated");
    expect(result.reasonCode).toBe("UNVALIDATED_MISSING_FACTS");
  });

  it("is unvalidated rather than wrong when the currency differs", () => {
    const result = validateReportedSettlement(
      reportedFromQuote(quote.lines, { gross: money(10_000, "BRL") }),
      quote,
    );
    expect(result.status).toBe("unvalidated");
    expect(result.reasonCode).toBe("UNVALIDATED_MISSING_FACTS");
  });

  it("never throws, even on structurally broken input", () => {
    const broken = {
      eventId: EVENT_ID,
      occurredAt: FACTS.occurredAt,
      gross: { currency: "USD", minor: "not-a-number" },
      lines: quote.lines,
    } as ReportedSettlement;
    expect(() => validateReportedSettlement(broken, quote)).not.toThrow();
    expect(validateReportedSettlement(broken, quote).status).toBe("unvalidated");
  });
});

describe("reconcileImportedSale — a missing rule must never block an import", () => {
  it("accepts the row as unvalidated instead of rejecting it", () => {
    const facts: SaleFacts = { ...FACTS, buyerCountry: "AR" };
    expect(tryResolve(DEFAULT_RULE_SNAPSHOT, dimensionsOf(facts), facts.occurredAt)).toBeNull();

    const reported = reportedFromQuote([
      { kind: "platform_fee", code: "hotmart_rate", amount: money(990) },
    ]);
    const result = reconcileImportedSale(facts, reported, DEFAULT_RULE_SNAPSHOT);
    expect(result.status).toBe("unvalidated");
    expect(result.reasonCode).toBe("UNVALIDATED_NO_RULE");
    // The reported amount survives untouched: imports are authoritative.
    expect(toMinor(result.reportedNet)).toBe(9_010n);
  });

  it("validates normally when the rule does exist", () => {
    const quote = quoteSettlement(FACTS, DEFAULT_RULE_SNAPSHOT);
    const result = reconcileImportedSale(FACTS, reportedFromQuote(quote.lines), DEFAULT_RULE_SNAPSHOT);
    expect(result.status).toBe("matched");
  });
});
