/**
 * Ledger storage behaviour: idempotency, the payout state machine, and the
 * frozen-snapshot refusal.
 *
 * No database is available in CI, so every case runs against the in-memory
 * transport — which enforces the same six-part uniqueness the Postgres unique
 * index does. Migration 0001 carries that index and migration 0002 the
 * immutability trigger; this file proves the application agrees with them.
 */
import { describe, expect, it } from "vitest";
import type { AuthContext, ForecastSnapshot, LedgerEvent, PayoutState, TransactionKey } from "@/contracts";
import { asId, isoDate, isoInstant, money, transactionKeyString } from "@/contracts";
import { DEMO_IDENTITIES, toAuthContext } from "../auth/identities";
import { FIXTURE_CORPUS, FIXTURE_IDS } from "../corpus-fixture";
import { EMPTY_CORPUS } from "../corpus-provider";
import { UNVALIDATED_VALIDATOR, failSoft } from "../reconciliation-provider";
import { buildRepositories } from "./core/factory";
import { rowsFromCorpus } from "./core/rows";
import { createMemoryTransport } from "./readonly/memory-transport";
import { PAYOUT_TRANSITIONS, isLegalPayoutTransition } from "./core/payout-state";

const operator: AuthContext = toAuthContext(DEMO_IDENTITIES[0]!);

function harness(seedCorpus = EMPTY_CORPUS) {
  const transport = createMemoryTransport(rowsFromCorpus(seedCorpus));
  const repos = buildRepositories({
    ctx: operator,
    transport,
    writable: true,
    validator: UNVALIDATED_VALIDATOR,
    now: () => "2026-10-05T00:00:00.000Z",
    newId: (p) => `${p}_test`,
  });
  return { transport, repos };
}

const key = (over: Partial<TransactionKey> = {}): TransactionKey => ({
  platformAccount: "hotmart_main",
  eventType: "sale",
  transactionId: "HP-000001",
  transactionVersion: "1",
  currency: "USD",
  lineId: "1",
  ...over,
});

type SaleEvent = Extract<LedgerEvent, { kind: "sale_reported" }>;

function sale(id: string, keys: readonly TransactionKey[]): SaleEvent {
  return {
    id: asId<"LedgerEvent">(id),
    tenantId: FIXTURE_IDS.tenantId,
    editionId: FIXTURE_IDS.editionId,
    kind: "sale_reported",
    occurredAt: isoInstant("2026-10-01T12:00:00.000Z"),
    importedAt: isoInstant("2026-10-02T02:00:00.000Z"),
    keys,
    gross: money(10_000),
    lines: [
      { kind: "platform_fee", code: "hotmart_rate", amount: money(990) },
      { kind: "producer", code: "producer_residual", partyId: "pty_rights_holder", amount: money(2_138) },
    ],
  };
}

const BATCH: readonly LedgerEvent[] = [
  sale("led_a", [key(), key({ lineId: "2" })]),
  sale("led_b", [key({ transactionId: "HP-000002" })]),
  sale("led_c", [key({ transactionId: "HP-000003" })]),
];

describe("importEvents is idempotent on the full six-part transaction key", () => {
  it("importing the same file twice inserts N then 0", async () => {
    const { repos, transport } = harness();

    const first = await repos.ledger.importEvents(operator, BATCH);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.value.received).toBe(3);
    expect(first.value.inserted).toBe(3);
    expect(first.value.duplicates).toBe(0);

    const rowsAfterFirst = transport.rows("ledger_events").length;
    const keysAfterFirst = transport.rows("ledger_event_keys").length;
    expect(keysAfterFirst).toBe(4);

    const second = await repos.ledger.importEvents(operator, BATCH);
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.value.inserted).toBe(0);
    expect(second.value.duplicates).toBe(3);

    // "Re-importing the same file must insert zero rows."
    expect(transport.rows("ledger_events").length).toBe(rowsAfterFirst);
    expect(transport.rows("ledger_event_keys").length).toBe(keysAfterFirst);
  });

  it("a corrected file at a NEW transaction version is a new row, not a duplicate", async () => {
    const { repos } = harness();
    await repos.ledger.importEvents(operator, [sale("led_v1", [key({ transactionVersion: "1" })])]);
    const corrected = await repos.ledger.importEvents(operator, [
      sale("led_v2", [key({ transactionVersion: "2" })]),
    ]);
    expect(corrected.ok).toBe(true);
    if (corrected.ok) expect(corrected.value.inserted).toBe(1);
  });

  it("transactionId alone is NOT the key: two lines of one transaction both import", async () => {
    const a = key({ lineId: "1" });
    const b = key({ lineId: "2" });
    expect(transactionKeyString(a)).not.toBe(transactionKeyString(b));
    const { repos, transport } = harness();
    await repos.ledger.importEvents(operator, [sale("led_multi", [a, b])]);
    expect(transport.rows("ledger_event_keys")).toHaveLength(2);
  });

  it("a missing rule yields `unvalidated` and never blocks the import", async () => {
    const { repos, transport } = harness();
    const outcome = await repos.ledger.importEvents(operator, BATCH);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.value.unvalidated).toBe(3);
    expect(outcome.value.matched).toBe(0);
    expect(outcome.value.variance).toBe(0);
    // The authoritative amounts were still stored.
    expect(transport.rows("ledger_events")).toHaveLength(3);
    const results = await repos.ledger.listReconciliation(operator);
    expect(results.every((r) => r.status === "unvalidated")).toBe(true);
    expect(results.every((r) => r.reasonCode === "UNVALIDATED_NO_RULE")).toBe(true);
  });

  it("a validator that throws degrades to `unvalidated`, it does not reject the import", async () => {
    const transport = createMemoryTransport();
    const repos = buildRepositories({
      ctx: operator,
      transport,
      writable: true,
      validator: failSoft({
        validate() {
          throw new Error("engine exploded");
        },
      }),
    });
    const outcome = await repos.ledger.importEvents(operator, BATCH);
    expect(outcome.ok).toBe(true);
    if (outcome.ok) expect(outcome.value.unvalidated).toBe(3);
    expect(transport.rows("ledger_events")).toHaveLength(3);
  });

  it("an event belonging to another tenant is refused, not silently retagged", async () => {
    const { repos, transport } = harness();
    const foreign: LedgerEvent = { ...sale("led_foreign", [key()]), tenantId: asId<"Tenant">("tnt_other") };
    const outcome = await repos.ledger.importEvents(operator, [foreign]);
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.refusedBecause).toBe("TENANT_MISMATCH");
    expect(transport.rows("ledger_events")).toHaveLength(0);
  });
});

describe("payout states are record-keeping only, and move forward one step", () => {
  it("the transition table is draft -> approved -> marked_paid, terminal", () => {
    expect(PAYOUT_TRANSITIONS.draft).toEqual(["approved"]);
    expect(PAYOUT_TRANSITIONS.approved).toEqual(["marked_paid"]);
    expect(PAYOUT_TRANSITIONS.marked_paid).toEqual([]);
  });

  const ILLEGAL: readonly [PayoutState, PayoutState][] = [
    ["draft", "marked_paid"],
    ["draft", "draft"],
    ["approved", "draft"],
    ["approved", "approved"],
    ["marked_paid", "approved"],
    ["marked_paid", "draft"],
    ["marked_paid", "marked_paid"],
  ];

  for (const [from, to] of ILLEGAL) {
    it(`rejects ${from} -> ${to}`, () => {
      expect(isLegalPayoutTransition(from, to)).toBe(false);
    });
  }

  it("the repository walks draft -> approved -> marked_paid and refuses the skip", async () => {
    const { repos } = harness(FIXTURE_CORPUS);
    const id = FIXTURE_IDS.sellerStatementId;

    const skip = await repos.ledger.setPayoutState(operator, id, "marked_paid");
    expect(skip.ok).toBe(false);

    const approved = await repos.ledger.setPayoutState(operator, id, "approved");
    expect(approved.ok).toBe(true);
    if (approved.ok) expect(approved.value.payoutState).toBe("approved");

    const paid = await repos.ledger.setPayoutState(operator, id, "marked_paid");
    expect(paid.ok).toBe(true);

    const back = await repos.ledger.setPayoutState(operator, id, "approved");
    expect(back.ok).toBe(false);
  });

  it("a statement in another tenant cannot be approved", async () => {
    // The repository is composed WITH an AuthContext, so the foreign tenant has
    // to be the one that composed it. (Passing a foreign ctx as an argument
    // would prove nothing: the contract's ctx parameter is documentation, the
    // closed-over one is the authority.)
    const foreignCtx: AuthContext = { ...operator, tenantId: asId<"Tenant">("tnt_other") };
    const repos = buildRepositories({
      ctx: foreignCtx,
      transport: createMemoryTransport(rowsFromCorpus(FIXTURE_CORPUS)),
      writable: true,
    });
    const outcome = await repos.ledger.setPayoutState(foreignCtx, FIXTURE_IDS.sellerStatementId, "approved");
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.refusedBecause).toBe("TENANT_MISMATCH");
  });
});

describe("a frozen forecast is frozen", () => {
  const snapshot: Omit<ForecastSnapshot, "tenantId"> = {
    id: asId<"ForecastSnapshot">("fcs_frozen"),
    opportunityId: FIXTURE_IDS.opportunityId,
    asOf: isoDate("2026-09-08"),
    horizonEnd: isoDate("2027-09-08"),
    seed: 20260908,
    draws: 10_000,
    engineVersion: "0.1.0",
    corpusVersion: "fixture-2026-09-08",
    ruleSnapshotId: asId<"RuleSnapshot">("rs_1"),
    inputCanonicalJson: '{"a":1}',
    ruleCanonicalJson: '{"b":2}',
    sha256: "b".repeat(64),
    frozenAt: isoInstant("2026-09-08T00:00:00.000Z"),
    result: {
      stage: "committed",
      draws: 10_000,
      seed: 20260908,
      contributionP10: money(-100),
      contributionP50: money(500),
      contributionP90: money(2_000),
      contributionExpected: money(600),
      lossProbabilityPpm: 210_000,
      peakWorkingCapitalP90: money(-4_000),
      monthly: [],
      sensitivity: [],
      widestInputGrade: "C",
      inputGrades: {},
    },
  };

  it("freezing twice refuses with FROZEN_SNAPSHOT and keeps the original digest", async () => {
    const { repos } = harness();
    const first = await repos.forecasts.freeze(operator, snapshot);
    expect(first.ok).toBe(true);

    const overwrite = await repos.forecasts.freeze(operator, {
      ...snapshot,
      sha256: "c".repeat(64),
      inputCanonicalJson: '{"a":999}',
    });
    expect(overwrite.ok).toBe(false);
    if (!overwrite.ok) expect(overwrite.refusedBecause).toBe("FROZEN_SNAPSHOT");

    const stored = await repos.forecasts.getSnapshot(operator, snapshot.id);
    expect(stored?.sha256).toBe("b".repeat(64));
    expect(stored?.inputCanonicalJson).toBe('{"a":1}');
  });

  it("variance is recorded against a frozen snapshot without touching it", async () => {
    const { repos } = harness();
    await repos.forecasts.freeze(operator, snapshot);
    const outcome = await repos.forecasts.recordVariance(
      operator, snapshot.id, "launch_delayed", "Channel review took three weeks.",
    );
    expect(outcome.ok).toBe(true);
    const stored = await repos.forecasts.getSnapshot(operator, snapshot.id);
    expect(stored?.sha256).toBe("b".repeat(64));
  });
});
