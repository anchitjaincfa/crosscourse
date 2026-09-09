import { describe, expect, it } from "vitest";
import { asId, canonical, isoInstant, toMinor } from "@/contracts";
import type { LedgerEvent, TenantId } from "@/contracts";
import { imbalancesOf } from "@/server/repositories/core/journal-balance";
import { planImport } from "./import-model";
import { journalFor, postingsFor, summariseJournals, journalView } from "./journal-model";
import { demoImportPlan } from "./demo-corpus";
import { canonicalSaleRow } from "./fixtures.test-helpers";

const TENANT: TenantId = asId<"Tenant">(canonical.CANONICAL_TENANT_ID);
const IMPORTED_AT = isoInstant("2026-10-02T02:00:00.000Z");
const plan = (rows: Parameters<typeof planImport>[0]) =>
  planImport(rows, { tenantId: TENANT, importedAt: IMPORTED_AT });

const EXPENSE_ACCOUNTS = [
  "platform_fee_expense", "affiliate_expense", "dispute_fee_expense",
  "production_cost", "marketing_cost", "support_cost",
];

describe("journals", () => {
  it("posts the canonical sale exactly as the fixture pins it", () => {
    const built = plan([canonicalSaleRow()]);
    const entry = built.journals[0]!;
    const postings = entry.postings.map((p) => ({ account: p.account, amount: Number(toMinor(p.amount)) }));
    expect(postings).toEqual(canonical.CANONICAL_SALE_JOURNAL.map((p) => ({ ...p })));
  });

  it("balances every journal to zero PER CURRENCY across the whole shipped report", () => {
    const journals = demoImportPlan().journals;
    expect(journals.length).toBeGreaterThan(0);
    for (const entry of journals) {
      expect(imbalancesOf(entry.postings)).toEqual([]);
    }
  });

  it("never sums across currencies when totalling debits and credits", () => {
    const usd = plan([canonicalSaleRow()]).journals.map((j) => journalView(j));
    const eur = plan([canonicalSaleRow({ transactionId: "HP-000002", currency: "EUR" })]).journals
      .map((j) => journalView(j));
    const summary = summariseJournals([...usd, ...eur]);
    expect(summary.currencies).toEqual(["EUR", "USD"]);
    expect(summary.totals).toHaveLength(2);
    for (const total of summary.totals) {
      expect(total.balanced).toBe(true);
      expect(toMinor(total.debits)).toBe(toMinor(total.credits));
    }
    expect(summary.unbalanced).toBe(0);
  });

  it("treats a reserve as a reclassification of cash and NEVER as an expense", () => {
    const built = plan([
      canonicalSaleRow(),
      canonicalSaleRow({
        transactionId: "HP-000001_rsv",
        eventType: "reserve_hold",
        grossMinor: "0",
        operatorReceiptMinor: String(canonical.CANONICAL_RESERVE_MINOR),
        paymentMethod: "platform_internal",
      }),
      canonicalSaleRow({
        transactionId: "HP-000001_rsv_rel",
        eventType: "reserve_release",
        grossMinor: "0",
        operatorReceiptMinor: `-${canonical.CANONICAL_RESERVE_MINOR}`,
        paymentMethod: "platform_internal",
      }),
    ]);

    const held = built.events.find((e) => e.kind === "reserve_held")!;
    const heldPostings = postingsFor(held).map((p) => ({
      account: p.account,
      amount: Number(toMinor(p.amount)),
    }));
    expect(heldPostings).toEqual(canonical.CANONICAL_RESERVE_JOURNAL.map((p) => ({ ...p })));

    const released = built.events.find((e) => e.kind === "reserve_released")!;
    const releasedPostings = postingsFor(released);
    expect(releasedPostings.map((p) => p.account).sort()).toEqual(["cash", "restricted_cash"]);
    expect(imbalancesOf(releasedPostings)).toEqual([]);

    // The invariant, stated as a test: no reserve movement anywhere in the
    // shipped report ever touches an expense, a cost or revenue.
    const reserveEvents = demoImportPlan().events.filter(
      (e: LedgerEvent) => e.kind === "reserve_held" || e.kind === "reserve_released",
    );
    expect(reserveEvents.length).toBeGreaterThan(0);
    for (const event of reserveEvents) {
      const accounts = postingsFor(event).map((p) => p.account);
      for (const account of accounts) {
        expect(EXPENSE_ACCOUNTS).not.toContain(account);
        expect(account).not.toBe("revenue");
      }
      expect(accounts.sort()).toEqual(["cash", "restricted_cash"]);
    }
  });

  it("reverses the STORED lines on a refund and never recomputes them", () => {
    // The stored sale deliberately disagrees with what current rules would
    // quote (3208). The refund must reverse 3111, the amount actually stored.
    const sale = canonicalSaleRow({ operatorReceiptMinor: "3111" });
    const refund = canonicalSaleRow({
      transactionId: "HP-000001_rfd",
      eventType: "refund",
      grossMinor: "-10000",
      operatorReceiptMinor: "-3111",
      reversesTransactionId: "HP-000001",
    });
    const built = plan([sale, refund]);

    const stored = built.events[0]!;
    const reversal = built.events[1]!;
    if (stored.kind !== "sale_reported") throw new Error("expected a sale");
    if (reversal.kind !== "refund_reported") throw new Error("expected a refund");

    expect(reversal.reversesEventId).toBe(stored.id);
    expect(reversal.lines).toHaveLength(stored.lines.length);
    reversal.lines.forEach((line, i) => {
      const original = stored.lines[i]!;
      expect(line.code).toBe(original.code);
      expect(line.kind).toBe(original.kind);
      expect(toMinor(line.amount)).toBe(-toMinor(original.amount));
    });

    const entry = journalFor(reversal)!;
    expect(entry.postings.map((p) => ({ account: p.account, amount: Number(toMinor(p.amount)) })))
      .toEqual([
        { account: "revenue", amount: 3_111 },
        { account: "receivable", amount: -3_111 },
      ]);
    expect(imbalancesOf(entry.postings)).toEqual([]);
  });
});
