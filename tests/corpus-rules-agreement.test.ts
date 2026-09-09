/**
 * Cross-surface check: the SIMULATED PLATFORM REPORT must agree with the RULE
 * that was in force on the day of each sale.
 *
 * This lives in `tests/` because the boundary guard forbids `src/corpus` and
 * `src/engine` from importing each other — which is exactly why they were free
 * to disagree. `src/corpus/sales-history.ts` charged the post-2026-09-21 fixed
 * fee of 1.00 on every row regardless of date, while the effective-dated rule
 * fixtures charge 0.50 before that date. Every pre-change sale therefore
 * reported a receipt 18-30 minor units away from the quote, and the
 * reconciliation surface showed 45 spurious variances that looked like a
 * finding but were a fixture bug.
 *
 * Nothing type-checked wrong. Both sides passed their own tests. The
 * disagreement only existed in the values, at the seam.
 */
import { describe, expect, it } from "vitest";
import { SALES_HISTORY, hotmartFixedFeeOn, HOTMART_FEE_CHANGE_DATE } from "@/corpus/sales-history";
import { DEFAULT_RULE_SNAPSHOT } from "@/engine/rules/fixtures";
import { quoteSettlement } from "@/engine/rules/settlement";
import { isoInstant, money } from "@/contracts";
import type { SaleFacts } from "@/contracts";

const CO_PRODUCER_PPM = 600_000;

const factsFor = (row: (typeof SALES_HISTORY)[number]): SaleFacts => ({
  platform: "hotmart",
  productType: "digital_course",
  producerCountry: "US",
  buyerCountry: row.buyerCountry,
  currency: row.currency,
  paymentMethod: row.paymentMethod,
  occurredAt: isoInstant(row.occurredAt),
  gross: money(row.grossMinor, row.currency),
  ...(row.affiliatePartyId ? { affiliate: { partyId: row.affiliatePartyId } } : {}),
  coProducers: [{ partyId: "pty_operator", ratePpm: CO_PRODUCER_PPM }],
});

/** Sales the rule fixtures actually cover: Hotmart, BR, card, USD. */
const quotableSales = SALES_HISTORY.filter(
  (r) =>
    r.eventType === "sale" &&
    r.platformAccount.startsWith("acct_hotmart") &&
    r.buyerCountry === "BR" &&
    r.currency === "USD" &&
    r.paymentMethod === "card",
);

describe("the simulated report agrees with the rule in force", () => {
  it("has sales on both sides of the fee change, or this test proves nothing", () => {
    const before = quotableSales.filter((r) => r.occurredAt.slice(0, 10) < HOTMART_FEE_CHANGE_DATE);
    const after = quotableSales.filter((r) => r.occurredAt.slice(0, 10) >= HOTMART_FEE_CHANGE_DATE);
    expect(before.length).toBeGreaterThan(0);
    expect(after.length).toBeGreaterThan(0);
  });

  it("quotes the operator's reported receipt to the minor unit, on every quotable sale", () => {
    const mismatches: string[] = [];
    for (const row of quotableSales) {
      const quote = quoteSettlement(factsFor(row), DEFAULT_RULE_SNAPSHOT);
      const coProducer = quote.lines.find((l) => l.kind === "co_producer");
      const quoted = BigInt(coProducer?.amount.minor ?? "0");
      const reported = BigInt(row.operatorReceiptMinor);
      if (quoted !== reported) {
        mismatches.push(
          `${row.transactionId} @ ${row.occurredAt.slice(0, 10)}: reported ${reported}, quoted ${quoted}`,
        );
      }
    }
    expect(mismatches.slice(0, 10)).toEqual([]);
    expect(mismatches).toHaveLength(0);
  });

  it("charges the fee schedule that was in force, not today's", () => {
    expect(hotmartFixedFeeOn("2026-09-20T23:59:59.000Z")).toBe(50n);
    expect(hotmartFixedFeeOn("2026-09-21T00:00:00.000Z")).toBe(100n);
  });

  it("conserves value on every quotable sale", () => {
    for (const row of quotableSales) {
      const quote = quoteSettlement(factsFor(row), DEFAULT_RULE_SNAPSHOT);
      const total = quote.lines.reduce((a, l) => a + BigInt(l.amount.minor), 0n);
      expect(total).toBe(BigInt(row.grossMinor));
    }
  });
});
