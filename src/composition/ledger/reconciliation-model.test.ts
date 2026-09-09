import { describe, expect, it } from "vitest";
import { RECONCILIATION_REASONS, asId, money } from "@/contracts";
import type { ReconciliationResult } from "@/contracts";
import {
  STATUS_LABEL, STATUS_TONE, ageingOf, reasonText, summariseReconciliation,
} from "./reconciliation-model";
import { demoImportPlan } from "./demo-corpus";

const result = (
  id: string,
  status: ReconciliationResult["status"],
  reasonCode: string,
  ageDays: number,
  variance?: number,
): ReconciliationResult => ({
  eventId: asId<"LedgerEvent">(id),
  status,
  reasonCode,
  reportedNet: money(1_000),
  ageDays,
  ...(variance === undefined ? {} : { variance: money(variance) }),
});

describe("reconciliation grouping", () => {
  const rows = [
    result("a", "matched", "MATCHED", 3, 0),
    result("b", "variance", "VARIANCE_AMOUNT", 44, -8),
    result("c", "variance", "VARIANCE_AMOUNT", 120, -12),
    result("d", "unvalidated", "UNVALIDATED_NO_RULE", 70),
    result("e", "unvalidated", "UNVALIDATED_MISSING_FACTS", 200),
  ];

  it("groups by status and keeps unvalidated as its own first-class outcome", () => {
    const summary = summariseReconciliation(rows);
    expect(summary.total).toBe(5);
    const byStatus = Object.fromEntries(summary.groups.map((g) => [g.status, g.count]));
    expect(byStatus).toEqual({ matched: 1, variance: 2, unvalidated: 2 });

    const unvalidated = summary.groups.find((g) => g.status === "unvalidated")!;
    expect(unvalidated.reasons.map((r) => r.code).sort())
      .toEqual(["UNVALIDATED_MISSING_FACTS", "UNVALIDATED_NO_RULE"]);
    expect(unvalidated.share).toBe("40.0%");
  });

  it("reads unvalidated as neutral and expected, not as an error", () => {
    expect(STATUS_TONE.unvalidated).toBe("neutral");
    expect(STATUS_LABEL.unvalidated).toBe("Accepted, not checked");
    expect(STATUS_TONE.variance).toBe("warn");
    expect(STATUS_TONE.matched).toBe("good");
  });

  it("totals variance per currency and never across currencies", () => {
    const mixed = [
      ...rows,
      { ...result("f", "variance", "VARIANCE_AMOUNT", 5), variance: money(-500, "EUR"), reportedNet: money(10, "EUR") },
    ];
    const variance = summariseReconciliation(mixed).groups.find((g) => g.status === "variance")!;
    expect(variance.varianceByCurrency.map((v) => v.currency)).toEqual(["EUR", "USD"]);
    expect(variance.varianceByCurrency.find((v) => v.currency === "USD")!.amount.minor).toBe("-20");
    expect(variance.varianceByCurrency.find((v) => v.currency === "EUR")!.amount.minor).toBe("-500");
  });

  it("ages every result into exactly one bucket", () => {
    const buckets = ageingOf(rows);
    expect(buckets.map((b) => b.count)).toEqual([1, 1, 1, 2]);
    expect(buckets.reduce((sum, b) => sum + b.count, 0)).toBe(rows.length);
    expect(summariseReconciliation(rows).oldestUnreconciledDays).toBe(200);
  });

  it("takes every reason string from the shared registry", () => {
    expect(reasonText("UNVALIDATED_NO_RULE")).toBe(RECONCILIATION_REASONS.UNVALIDATED_NO_RULE);
    expect(reasonText("MATCHED")).toBe(RECONCILIATION_REASONS.MATCHED);
    for (const row of demoImportPlan().reconciliation) {
      expect(Object.keys(RECONCILIATION_REASONS)).toContain(row.reasonCode);
    }
  });
});
