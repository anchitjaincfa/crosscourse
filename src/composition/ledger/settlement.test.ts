import { describe, expect, it } from "vitest";
import { asId, canonical, isoInstant, toMinor } from "@/contracts";
import type { TenantId } from "@/contracts";
import { planImport } from "./import-model";
import { attributeVariance, waterfallOf } from "./reconciliation-model";
import { OPERATOR_PARTY_ID, quoteReportedSale, reconcileImportedRow } from "./settlement";
import { canonicalSaleRow } from "./fixtures.test-helpers";

const TENANT: TenantId = asId<"Tenant">(canonical.CANONICAL_TENANT_ID);
const IMPORTED_AT = isoInstant("2026-10-02T02:00:00.000Z");

describe("settlement quoting for an imported row", () => {
  it("reproduces the canonical waterfall exactly, affiliate on the NET", () => {
    const quoted = quoteReportedSale(canonicalSaleRow());
    expect(quoted).not.toBeNull();
    const lines = quoted!.quote.lines.map((l) => ({
      kind: l.kind,
      code: l.code,
      amount: Number(toMinor(l.amount)),
      ...(l.partyId === undefined ? {} : { partyId: l.partyId }),
    }));
    expect(lines).toEqual(canonical.CANONICAL_SETTLEMENT_LINES.map((l) => ({ ...l })));

    // The bug this pins: 40% of the NET (8910) is 3564, not 40% of the gross.
    const affiliate = lines.find((l) => l.kind === "affiliate");
    expect(affiliate?.amount).toBe(3564);
    expect(affiliate?.amount).not.toBe(4000);

    const total = lines.reduce((sum, l) => sum + l.amount, 0);
    expect(total).toBe(10_000);
  });

  it("draws the waterfall from the quote, with the residual absorbing rounding", () => {
    const quoted = quoteReportedSale(canonicalSaleRow());
    const w = waterfallOf(quoted!);
    expect(Number(toMinor(w.gross))).toBe(10_000);
    expect(Number(toMinor(w.platformFees))).toBe(1_090);
    expect(Number(toMinor(w.affiliate))).toBe(3_564);
    expect(Number(toMinor(w.coProducers))).toBe(3_208);
    expect(Number(toMinor(w.producerResidual))).toBe(2_138);
  });

  it("classifies a report that agrees with the quote as matched", () => {
    const row = canonicalSaleRow();
    const result = reconcileImportedRow({
      row,
      eventId: asId<"LedgerEvent">("led_test"),
      importedAt: IMPORTED_AT,
    });
    expect(result.status).toBe("matched");
    expect(result.reasonCode).toBe("MATCHED");
    expect(Number(toMinor(result.variance!))).toBe(0);
    expect(result.ageDays).toBe(0);
  });

  it("reports a variance against the quote WITHOUT changing the imported amount", () => {
    const row = canonicalSaleRow({ operatorReceiptMinor: "3200" });
    const plan = planImport([row], { tenantId: TENANT, importedAt: IMPORTED_AT });
    const event = plan.events[0]!;
    const result = plan.reconciliation[0]!;

    expect(result.status).toBe("variance");
    expect(result.reasonCode).toBe("VARIANCE_AMOUNT");
    expect(Number(toMinor(result.reportedNet))).toBe(3_200);
    expect(Number(toMinor(result.quotedNet!))).toBe(3_208);
    expect(Number(toMinor(result.variance!))).toBe(-8);

    // The stored line is the REPORTED amount. The quote did not overwrite it.
    expect(event.kind).toBe("sale_reported");
    if (event.kind !== "sale_reported") throw new Error("expected a sale");
    expect(Number(toMinor(event.lines[0]!.amount))).toBe(3_200);
  });

  it("attributes a variance to a specific line, and says which lines were not reported", () => {
    const row = canonicalSaleRow({ operatorReceiptMinor: "3200" });
    const plan = planImport([row], { tenantId: TENANT, importedAt: IMPORTED_AT });
    const attribution = attributeVariance(plan.events[0]!, quoteReportedSale(row));

    const share = attribution.find((a) => a.kind === "co_producer" && a.partyId === OPERATOR_PARTY_ID);
    expect(share).toBeDefined();
    expect(share!.unreported).toBe(false);
    expect(Number(toMinor(share!.difference!))).toBe(-8);

    // The report states a gross and the operator receipt and nothing else. The
    // other quoted lines are labelled unreported, never diffed against zero.
    const affiliate = attribution.find((a) => a.kind === "affiliate");
    expect(affiliate!.unreported).toBe(true);
    expect(affiliate!.difference).toBeUndefined();

    const gross = attribution.find((a) => a.kind === "gross");
    expect(Number(toMinor(gross!.difference!))).toBe(0);
  });

  it("yields unvalidated — never a rejection — when no rule covers the dimensions", () => {
    const row = canonicalSaleRow({
      platformAccount: "acct_direct_owned",
      paymentMethod: "crypto_stablecoin",
      buyerCountry: "EG",
      operatorReceiptMinor: "12480",
      grossMinor: "12900",
    });
    expect(quoteReportedSale(row)).toBeNull();

    const plan = planImport([row], { tenantId: TENANT, importedAt: IMPORTED_AT });
    expect(plan.summary.inserted).toBe(1);
    expect(plan.summary.unvalidated).toBe(1);
    expect(plan.reconciliation[0]!.status).toBe("unvalidated");
    expect(plan.reconciliation[0]!.reasonCode).toBe("UNVALIDATED_NO_RULE");
    // The imported amount survives untouched.
    const event = plan.events[0]!;
    if (event.kind !== "sale_reported") throw new Error("expected a sale");
    expect(Number(toMinor(event.gross))).toBe(12_900);
    expect(Number(toMinor(event.lines[0]!.amount))).toBe(12_480);
  });
});
