/**
 * The journal invariant: a journal sums to zero PER CURRENCY.
 *
 * The canonical fixture's two journals are exercised here by hand, because the
 * point of a hand-checkable fixture is that a test can check it by hand. The
 * database enforces the same rule with a deferred constraint trigger
 * (migration 0002); this file is what enforces it in read-only demo mode and in
 * CI, where there is no database at all.
 */
import { describe, expect, it } from "vitest";
import type { JournalEntry, JournalPosting } from "@/contracts";
import { asId, canonical, isoInstant, money } from "@/contracts";
import { assertJournalBalances, balanceByCurrency, imbalancesOf, journalBalances } from "./core/journal-balance";

const entry = (postings: readonly JournalPosting[]): JournalEntry => ({
  id: asId<"Journal">("jrn_test"),
  tenantId: asId<"Tenant">("tnt_demo"),
  editionId: asId<"Edition">("edn_test"),
  sourceEventId: asId<"LedgerEvent">("led_test"),
  occurredAt: isoInstant("2026-10-01T12:00:00.000Z"),
  narrative: "test",
  postings,
});

describe("journals balance to zero per currency", () => {
  it("the canonical sale journal balances (receivable 3208 / revenue -3208)", () => {
    const postings = canonical.CANONICAL_SALE_JOURNAL.map((p) => ({
      account: p.account,
      amount: money(p.amount),
    }));
    expect(journalBalances(entry(postings))).toBe(true);
    expect(imbalancesOf(postings)).toEqual([]);
  });

  it("the canonical reserve journal balances — a reclassification, not an expense", () => {
    const postings = canonical.CANONICAL_RESERVE_JOURNAL.map((p) => ({
      account: p.account,
      amount: money(p.amount),
    }));
    expect(journalBalances(entry(postings))).toBe(true);
    // Restricted cash up, cash down: contribution is untouched.
    expect(postings.map((p) => p.account).sort()).toEqual(["cash", "restricted_cash"]);
  });

  it("the canonical refund journal reverses the STORED lines exactly", () => {
    const sale = canonical.CANONICAL_SALE_JOURNAL.map((p) => ({ account: p.account, amount: money(p.amount) }));
    const refund = canonical.CANONICAL_REFUND_JOURNAL.map((p) => ({ account: p.account, amount: money(p.amount) }));
    expect(journalBalances(entry(refund))).toBe(true);
    // Every refund posting is the exact negation of a sale posting.
    for (const line of refund) {
      const match = sale.find((s) => s.account === line.account);
      expect(match).toBeDefined();
      expect(BigInt(line.amount.minor)).toBe(-BigInt(match!.amount.minor));
    }
  });

  it("an unbalanced journal is caught, and named", () => {
    const postings: readonly JournalPosting[] = [
      { account: "receivable", amount: money(3_208) },
      { account: "revenue", amount: money(-3_000) },
    ];
    expect(journalBalances(entry(postings))).toBe(false);
    expect(imbalancesOf(postings)).toEqual([{ currency: "USD", minor: "208" }]);
    expect(() => assertJournalBalances(entry(postings))).toThrow(/does not balance/);
  });

  it("balance is PER CURRENCY: two currencies that cancel across each other do NOT balance", () => {
    const postings: readonly JournalPosting[] = [
      { account: "cash", amount: money(1_000, "USD") },
      { account: "revenue", amount: money(-1_000, "BRL") },
    ];
    const totals = balanceByCurrency(postings);
    expect(totals.get("USD")).toBe(1_000n);
    expect(totals.get("BRL")).toBe(-1_000n);
    // Summing across currencies would show zero. That is the bug this prevents.
    expect(journalBalances(entry(postings))).toBe(false);
    expect(imbalancesOf(postings)).toHaveLength(2);
  });

  it("a multi-currency journal that balances within each currency is accepted", () => {
    const postings: readonly JournalPosting[] = [
      { account: "cash", amount: money(1_000, "USD") },
      { account: "revenue", amount: money(-1_000, "USD") },
      { account: "cash", amount: money(500, "BRL") },
      { account: "revenue", amount: money(-500, "BRL") },
    ];
    expect(journalBalances(entry(postings))).toBe(true);
  });

  it("amounts are bigint minor units end to end — no float ever appears", () => {
    // 0.1 + 0.2 in cents. A float path would produce 30.000000000000004.
    const postings: readonly JournalPosting[] = [
      { account: "cash", amount: money(10) },
      { account: "cash", amount: money(20) },
      { account: "revenue", amount: money(-30) },
    ];
    expect(balanceByCurrency(postings).get("USD")).toBe(0n);
  });
});
