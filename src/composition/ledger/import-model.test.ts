import { describe, expect, it } from "vitest";
import { DUPLICATE_ROWS, SALES_HISTORY, SALES_HISTORY_WITH_DUPLICATES } from "@/corpus";
import { asId, canonical, isoInstant, transactionKeyString } from "@/contracts";
import type { TenantId } from "@/contracts";
import { parseImportText, planImport, replayTwice } from "./import-model";
import { transactionKeyOf } from "./keys";
import { canonicalSaleRow } from "./fixtures.test-helpers";

const TENANT: TenantId = asId<"Tenant">(canonical.CANONICAL_TENANT_ID);
const IMPORTED_AT = isoInstant("2026-10-01T06:00:00.000Z");
const options = { tenantId: TENANT, importedAt: IMPORTED_AT };

describe("import summary", () => {
  it("inserts every row of a fresh report and reports no duplicates", () => {
    const plan = planImport(SALES_HISTORY, options);
    expect(plan.summary.received).toBe(SALES_HISTORY.length);
    expect(plan.summary.inserted).toBe(SALES_HISTORY.length);
    expect(plan.summary.duplicates).toBe(0);
    expect(plan.summary.matched + plan.summary.variance + plan.summary.unvalidated)
      .toBe(plan.summary.inserted);
  });

  it("re-importing the same file inserts ZERO rows", () => {
    const [first, second] = replayTwice(SALES_HISTORY, options);
    expect(first.summary.inserted).toBe(SALES_HISTORY.length);
    expect(first.summary.duplicates).toBe(0);
    expect(second.summary.inserted).toBe(0);
    expect(second.summary.duplicates).toBe(SALES_HISTORY.length);
    expect(second.summary.received).toBe(SALES_HISTORY.length);
  });

  it("counts the corpus's deliberate duplicate set as duplicates in one pass", () => {
    const plan = planImport(SALES_HISTORY_WITH_DUPLICATES, options);
    expect(DUPLICATE_ROWS.length).toBeGreaterThan(0);
    expect(plan.summary.received).toBe(SALES_HISTORY.length + DUPLICATE_ROWS.length);
    expect(plan.summary.inserted).toBe(SALES_HISTORY.length);
    expect(plan.summary.duplicates).toBe(DUPLICATE_ROWS.length);
  });

  it("keys on all six parts: one differing component makes a row NEW, not a duplicate", () => {
    const row = canonicalSaleRow();
    const first = planImport([row], options);
    for (const changed of [
      canonicalSaleRow({ transactionVersion: "2" }),
      canonicalSaleRow({ platformAccount: "acct_hotmart_es" }),
      canonicalSaleRow({ currency: "EUR" }),
      canonicalSaleRow({ eventType: "refund", operatorReceiptMinor: "-3208", grossMinor: "-10000" }),
    ]) {
      const again = planImport([changed], { ...options, existingEvents: first.events });
      expect(again.summary.inserted).toBe(1);
      expect(again.summary.duplicates).toBe(0);
    }
    // ...and the identical row is a duplicate.
    const identical = planImport([canonicalSaleRow()], { ...options, existingEvents: first.events });
    expect(identical.summary.inserted).toBe(0);
    expect(identical.summary.duplicates).toBe(1);
    expect(transactionKeyString(transactionKeyOf(row)).split("|")).toHaveLength(6);
  });

  it("accepts rows no rule can price, and marks them unvalidated rather than rejecting them", () => {
    const plan = planImport(SALES_HISTORY, options);
    expect(plan.summary.unvalidated).toBeGreaterThan(0);
    expect(plan.summary.matched).toBeGreaterThan(0);

    const unpriceable = plan.rows.find((r) => r.row.platformAccount === "acct_direct_owned");
    expect(unpriceable).toBeDefined();
    expect(unpriceable!.duplicate).toBe(false);
    expect(unpriceable!.event).toBeDefined();
    expect(unpriceable!.reconciliation!.status).toBe("unvalidated");
    expect(unpriceable!.reconciliation!.reasonCode).toBe("UNVALIDATED_NO_RULE");
  });

  it("produces one journal per event that moves money", () => {
    const plan = planImport(SALES_HISTORY, options);
    expect(plan.journals.length).toBeGreaterThan(0);
    expect(plan.journals.length).toBeLessThanOrEqual(plan.events.length);
    const sources = new Set(plan.journals.map((j) => String(j.sourceEventId)));
    expect(sources.size).toBe(plan.journals.length);
  });
});

describe("parsing pasted reports", () => {
  it("accepts a JSON array and a newline-delimited list", () => {
    const rows = [canonicalSaleRow(), canonicalSaleRow({ transactionId: "HP-000002" })];
    const asArray = parseImportText(JSON.stringify(rows));
    expect(asArray.rows).toHaveLength(2);
    expect(asArray.failures).toEqual([]);

    const asLines = parseImportText(rows.map((r) => JSON.stringify(r)).join("\n"));
    expect(asLines.rows).toHaveLength(2);
  });

  it("reports the rows it could not parse instead of importing a guess", () => {
    const result = parseImportText(JSON.stringify([canonicalSaleRow(), { transactionId: "only-this" }]));
    expect(result.rows).toHaveLength(1);
    expect(result.failures).toHaveLength(1);
    expect(result.failures[0]!.index).toBe(1);
  });

  it("refuses a float amount: money is a minor-unit decimal string at every boundary", () => {
    const result = parseImportText(
      JSON.stringify([{ ...canonicalSaleRow(), grossMinor: 100.5 }]),
    );
    expect(result.rows).toHaveLength(0);
    expect(result.failures).toHaveLength(1);
  });
});
