import { describe, expect, it } from "vitest";
import { asId, isoInstant, money, type LedgerEvent, type LedgerEventId, type Statement } from "@/contracts";
import { toCsv } from "./csv";
import {
  ledgerEventRows,
  ledgerEventsCsv,
  parseExportableTable,
  rankingKeyFor,
  statementsCsv,
} from "./exports";

const TENANT = asId<"Tenant">("tnt_demo");
const EDITION = asId<"Edition">("edn_1");
const SALE_ID = asId<"LedgerEvent">("led_sale_0001") as LedgerEventId;

const key = (lineId: string) => ({
  platformAccount: "hotmart_main",
  eventType: "sale",
  transactionId: "HP-000001",
  transactionVersion: "1",
  currency: "USD",
  lineId,
});

/** The canonical sale: gross 10000, fees 990 + 100, affiliate 3564, co-producer 3208, residual 2138. */
const sale: LedgerEvent = {
  id: SALE_ID,
  tenantId: TENANT,
  editionId: EDITION,
  kind: "sale_reported",
  occurredAt: isoInstant("2026-10-01T12:00:00.000Z"),
  importedAt: isoInstant("2026-10-02T02:00:00.000Z"),
  keys: [key("1"), key("2"), key("3"), key("4"), key("5")],
  gross: money(10_000),
  lines: [
    { kind: "platform_fee", code: "hotmart_rate", amount: money(990) },
    { kind: "platform_fee", code: "hotmart_fixed", amount: money(100) },
    { kind: "affiliate", code: "affiliate_commission", partyId: "pty_seller_br", amount: money(3_564) },
    { kind: "co_producer", code: "co_producer_share", partyId: "pty_operator", amount: money(3_208) },
    { kind: "producer", code: "producer_residual", partyId: "pty_rights_holder", amount: money(2_138) },
  ],
};

const reserve: LedgerEvent = {
  id: asId<"LedgerEvent">("led_reserve_0001") as LedgerEventId,
  tenantId: TENANT,
  editionId: EDITION,
  kind: "reserve_held",
  occurredAt: isoInstant("2026-10-01T12:00:00.000Z"),
  importedAt: isoInstant("2026-10-02T02:00:00.000Z"),
  keys: [{ ...key("1"), eventType: "reserve" }],
  amount: money(1_000),
};

const refund: LedgerEvent = {
  id: asId<"LedgerEvent">("led_refund_0001") as LedgerEventId,
  tenantId: TENANT,
  editionId: EDITION,
  kind: "refund_reported",
  occurredAt: isoInstant("2026-10-20T12:00:00.000Z"),
  importedAt: isoInstant("2026-10-21T02:00:00.000Z"),
  keys: [{ ...key("1"), eventType: "refund" }],
  reversesEventId: SALE_ID,
  lines: [{ kind: "producer", code: "producer_residual", partyId: "pty_rights_holder", amount: money(-2_138) }],
};

describe("ledgerEventRows", () => {
  it("emits one row per settlement line, because the idempotency key is per line", () => {
    const rows = ledgerEventRows([sale]);
    expect(rows).toHaveLength(5);
    expect(rows.map((r) => r.lineCode)).toEqual([
      "hotmart_rate",
      "hotmart_fixed",
      "affiliate_commission",
      "co_producer_share",
      "producer_residual",
    ]);
  });

  it("keeps the settlement order the contract fixes: fees, then affiliate, then co-producer, then residual", () => {
    const kinds = ledgerEventRows([sale]).map((r) => r.lineKind);
    expect(kinds).toEqual(["platform_fee", "platform_fee", "affiliate", "co_producer", "producer"]);
  });

  it("carries the full six-part transaction key per line, not the transaction id alone", () => {
    const first = ledgerEventRows([sale])[0]!;
    expect(first.transactionKey).toBe("hotmart_main|sale|HP-000001|1|USD|1");
    expect(ledgerEventRows([sale])[4]!.transactionKey).toBe("hotmart_main|sale|HP-000001|1|USD|5");
  });

  it("emits a single row for an event that carries an amount rather than lines", () => {
    const rows = ledgerEventRows([reserve]);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.lineKind).toBe("");
    expect(rows[0]!.amount.minor).toBe("1000");
  });

  it("records what a refund reverses, so a claw-back is traceable to its sale", () => {
    const rows = ledgerEventRows([refund]);
    expect(rows[0]!.reversesEventId).toBe(SALE_ID);
    expect(rows[0]!.amount.minor).toBe("-2138");
  });
});

describe("ledgerEventsCsv", () => {
  it("exports money as a minor-unit integer beside its currency, never as a float", () => {
    const csv = toCsv(ledgerEventsCsv([sale]));
    const lines = csv.trimEnd().split("\r\n");
    expect(lines[0]).toContain("currency,amount_minor");
    expect(lines[1]).toContain(",USD,990,");
    expect(csv).not.toMatch(/9\.90/);
  });

  it("writes a negative amount unquoted and unprefixed: it is money, not a formula", () => {
    const csv = toCsv(ledgerEventsCsv([refund]));
    expect(csv).toContain(",USD,-2138,");
    expect(csv).not.toContain("'-2138");
  });
});

describe("statementsCsv", () => {
  const statement: Statement = {
    id: asId<"Statement">("stm_pty_seller_br"),
    tenantId: TENANT,
    partyId: asId<"Party">("pty_seller_br"),
    partyName: 'Ribeiro, Ana "Aninha"',
    periodFrom: isoInstant("2026-10-01T00:00:00.000Z"),
    periodTo: isoInstant("2026-10-31T23:59:59.000Z"),
    lines: [{ label: "Earned on reported sales", account: "revenue", amount: money(3_564), eventCount: 1 }],
    grossEarned: money(3_564),
    refundsReversed: money(0),
    withholdingDeclared: money(0),
    netPayable: money(3_564),
    payoutState: "draft",
    excludedUnreconciledCount: 2,
  };

  it("escapes a party name containing a comma and quotes", () => {
    const csv = toCsv(statementsCsv([statement]));
    expect(csv).toContain('"Ribeiro, Ana ""Aninha"""');
  });

  it("exports the count of transactions excluded for being unreconciled", () => {
    const csv = toCsv(statementsCsv([statement]));
    expect(csv.trimEnd().split("\r\n")[0]).toContain("excluded_unreconciled_count");
    expect(csv).toContain(",draft,2,1");
  });
});

describe("table names and ranking keys", () => {
  it("accepts only the four exportable tables", () => {
    expect(parseExportableTable("ledger_events")).toBe("ledger_events");
    expect(parseExportableTable("everything")).toBeNull();
    expect(parseExportableTable("../../etc/passwd")).toBeNull();
  });

  it("names the ranking key per stage and never invents a blended one", () => {
    expect(rankingKeyFor("prospect")).toBe("contribution_expected");
    expect(rankingKeyFor("committed")).toBe("contribution_p50");
    expect(rankingKeyFor("archived")).toBe("none");
  });
});
