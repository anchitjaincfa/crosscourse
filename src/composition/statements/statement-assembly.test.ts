import { describe, expect, it } from "vitest";
import {
  asId,
  isoInstant,
  money,
  toMinor,
  type LedgerEvent,
  type LedgerEventId,
  type ReconciliationResult,
} from "@/contracts";
import { assembleStatement } from "./statement-assembly";

const TENANT = asId<"Tenant">("tnt_demo");
const EDITION = asId<"Edition">("edn_negotiation_pt_br_v1");
const RIGHTS_HOLDER = asId<"Party">("pty_rights_holder");
const SELLER = asId<"Party">("pty_seller_br");

const eventId = (n: string): LedgerEventId => asId<"LedgerEvent">(n);

/** The canonical sale: gross 10000, affiliate 3564, co-producer 3208, residual 2138. */
function sale(id: string, occurredAt: string): LedgerEvent {
  return {
    id: eventId(id),
    tenantId: TENANT,
    editionId: EDITION,
    kind: "sale_reported",
    occurredAt: isoInstant(occurredAt),
    importedAt: isoInstant("2026-10-02T02:00:00.000Z"),
    keys: [],
    gross: money(10_000),
    lines: [
      { kind: "platform_fee", code: "hotmart_rate", amount: money(990) },
      { kind: "platform_fee", code: "hotmart_fixed", amount: money(100) },
      { kind: "affiliate", code: "affiliate_commission", partyId: SELLER, amount: money(3_564) },
      { kind: "co_producer", code: "co_producer_share", partyId: "pty_operator", amount: money(3_208) },
      { kind: "producer", code: "producer_residual", partyId: RIGHTS_HOLDER, amount: money(2_138) },
    ],
  };
}

/** A refund reverses the STORED original lines; it never recomputes them. */
function refund(id: string, reverses: string, occurredAt: string): LedgerEvent {
  return {
    id: eventId(id),
    tenantId: TENANT,
    editionId: EDITION,
    kind: "refund_reported",
    occurredAt: isoInstant(occurredAt),
    importedAt: isoInstant("2026-10-20T02:00:00.000Z"),
    keys: [],
    reversesEventId: eventId(reverses),
    lines: [
      { kind: "producer", code: "producer_residual", partyId: RIGHTS_HOLDER, amount: money(-2_138) },
    ],
  };
}

const recon = (id: string, status: ReconciliationResult["status"], reasonCode: string): ReconciliationResult => ({
  eventId: eventId(id),
  status,
  reasonCode,
  reportedNet: money(10_000),
  ageDays: 1,
});

const base = {
  tenantId: TENANT,
  partyId: RIGHTS_HOLDER,
  partyName: "Priya Raman",
  periodFrom: isoInstant("2026-10-01T00:00:00.000Z"),
  periodTo: isoInstant("2026-10-31T23:59:59.000Z"),
};

describe("assembleStatement", () => {
  it("includes only matched transactions and counts the rest as excluded", () => {
    const { statement, excluded } = assembleStatement({
      ...base,
      events: [
        sale("led_matched", "2026-10-01T12:00:00.000Z"),
        sale("led_unvalidated", "2026-10-05T12:00:00.000Z"),
        sale("led_variance", "2026-10-06T12:00:00.000Z"),
        sale("led_no_result", "2026-10-07T12:00:00.000Z"),
      ],
      reconciliation: [
        recon("led_matched", "matched", "MATCHED"),
        recon("led_unvalidated", "unvalidated", "UNVALIDATED_NO_RULE"),
        recon("led_variance", "variance", "VARIANCE_AMOUNT"),
      ],
    });

    // Only the matched sale's producer residual is earned.
    expect(statement.grossEarned.minor).toBe("2138");
    expect(statement.netPayable.minor).toBe("2138");
    expect(statement.excludedUnreconciledCount).toBe(3);
    expect(excluded.map((e) => e.reason).sort()).toEqual(["not_reconciled", "unvalidated", "variance"]);
    // The size of the gap is visible, not just the count.
    expect(excluded.every((e) => e.partyAmount.minor === "2138")).toBe(true);
  });

  it("never lets an unreconciled transaction reach a total", () => {
    const { statement } = assembleStatement({
      ...base,
      events: [sale("led_only", "2026-10-01T12:00:00.000Z")],
      reconciliation: [recon("led_only", "unvalidated", "UNVALIDATED_NO_RULE")],
    });
    expect(statement.grossEarned.minor).toBe("0");
    expect(statement.netPayable.minor).toBe("0");
    expect(statement.lines).toHaveLength(0);
    expect(statement.excludedUnreconciledCount).toBe(1);
  });

  it("subtracts refunds as a reversal of the stored lines", () => {
    const { statement } = assembleStatement({
      ...base,
      events: [
        sale("led_a", "2026-10-01T12:00:00.000Z"),
        sale("led_b", "2026-10-02T12:00:00.000Z"),
        refund("led_r", "led_b", "2026-10-09T12:00:00.000Z"),
      ],
      reconciliation: [
        recon("led_a", "matched", "MATCHED"),
        recon("led_b", "matched", "MATCHED"),
        recon("led_r", "matched", "MATCHED"),
      ],
    });
    expect(statement.grossEarned.minor).toBe("4276");
    expect(statement.refundsReversed.minor).toBe("2138");
    expect(statement.netPayable.minor).toBe("2138");
    expect(statement.excludedUnreconciledCount).toBe(0);
  });

  it("sees only the party's own lines and only its own period", () => {
    const inside = assembleStatement({
      ...base,
      partyId: SELLER,
      partyName: "Ana Ribeiro",
      events: [sale("led_a", "2026-10-01T12:00:00.000Z")],
      reconciliation: [recon("led_a", "matched", "MATCHED")],
    });
    expect(inside.statement.grossEarned.minor).toBe("3564");

    const outside = assembleStatement({
      ...base,
      events: [sale("led_a", "2026-11-04T12:00:00.000Z")],
      reconciliation: [recon("led_a", "matched", "MATCHED")],
    });
    expect(outside.statement.grossEarned.minor).toBe("0");
    expect(outside.statement.excludedUnreconciledCount).toBe(0);
  });

  it("never puts a platform fee on a counterparty statement", () => {
    const { statement } = assembleStatement({
      ...base,
      events: [sale("led_a", "2026-10-01T12:00:00.000Z")],
      reconciliation: [recon("led_a", "matched", "MATCHED")],
    });
    expect(statement.lines.every((l) => l.account !== "platform_fee_expense")).toBe(true);
  });

  it("applies an operator-declared withholding rate and keeps the lines summing to net", () => {
    const { statement, withholding } = assembleStatement({
      ...base,
      events: [sale("led_a", "2026-10-01T12:00:00.000Z")],
      reconciliation: [recon("led_a", "matched", "MATCHED")],
      declaredRatePpm: 150_000,
    });
    // 2138 x 150_000 / 1_000_000 = 320.7 -> 320 (truncated toward zero)
    expect(withholding.amount.minor).toBe("320");
    expect(statement.withholdingDeclared.minor).toBe("320");
    expect(statement.netPayable.minor).toBe("1818");
    const lineTotal = statement.lines.reduce((sum, l) => sum + toMinor(l.amount), 0n);
    expect(lineTotal).toBe(toMinor(statement.netPayable));
  });

  it("prefers a declared withholding EVENT over a supplied rate, never both", () => {
    const declaration: LedgerEvent = {
      id: eventId("led_wh"),
      tenantId: TENANT,
      editionId: EDITION,
      kind: "withholding_declared",
      occurredAt: isoInstant("2026-10-15T00:00:00.000Z"),
      importedAt: isoInstant("2026-10-15T00:00:00.000Z"),
      keys: [],
      partyId: RIGHTS_HOLDER,
      amount: money(200),
      declaredRatePpm: 93_545,
      declaredBasis: "Producer residual",
    };
    const { statement, withholding } = assembleStatement({
      ...base,
      events: [sale("led_a", "2026-10-01T12:00:00.000Z"), declaration],
      reconciliation: [recon("led_a", "matched", "MATCHED")],
      declaredRatePpm: 150_000,
    });
    expect(statement.withholdingDeclared.minor).toBe("200");
    expect(statement.netPayable.minor).toBe("1938");
    // The reported rate is the one the operator declared on the event, not the
    // argument that was ignored and not a placeholder zero.
    expect(withholding.declaredRatePpm).toBe(93_545);
    expect(withholding.declaredBasis).toBe("Producer residual");
  });

  it("ignores events belonging to another tenant", () => {
    const original = sale("led_a", "2026-10-01T12:00:00.000Z");
    const foreign: LedgerEvent = { ...original, tenantId: asId<"Tenant">("tnt_other") };
    const { statement } = assembleStatement({
      ...base,
      events: [foreign],
      reconciliation: [recon("led_a", "matched", "MATCHED")],
    });
    expect(statement.grossEarned.minor).toBe("0");
  });
});
