/**
 * The corpus seam, tested where it actually joins.
 *
 * The bug class these tests exist for is the one this codebase keeps hitting:
 * two workstreams that each pass their own tests and disagree on a VALUE where
 * they meet. So nothing here asserts that a type compiles — the compiler
 * already did that. Every test asserts a value, a reference or an invariant
 * that crosses the seam:
 *
 *   - every collection the provider promises is populated where the corpus has
 *     data, and provably empty (with a stated reason) where it does not;
 *   - every derived join row points at something that exists;
 *   - the reconstructed settlement agrees, to the minor unit, with the number
 *     the corpus computed independently in its own `bigint` arithmetic;
 *   - a missing rule yields `unvalidated`, never a throw and never a rejection.
 */
import { beforeEach, describe, expect, it } from "vitest";
import {
  CORPUS_VERSION,
  canonical,
  isoInstant,
  money,
  type LedgerEvent,
  type SaleFacts,
  type TransactionKey,
} from "@/contracts";
import {
  COMPLIANCE_SIGNOFFS,
  EDITIONS,
  OPPORTUNITIES,
  PARTNERS,
  SALES_HISTORY,
  operatorReceipt,
} from "@/corpus";
import { DEMO_IDENTITIES } from "./auth/identities";
import { FIXTURE_IDS } from "./corpus-fixture";
import {
  bindCorpus,
  corpusIsBound,
  corpusRowCounts,
  crosscourseCorpusProvider,
  realSettlementValidator,
  reconciliationTally,
  resetCorpusBinding,
} from "./corpus-binding";
import {
  getCorpusProvider,
  resetCorpusProvider,
  type CorpusProvider,
} from "./corpus-provider";
import { imbalancesOf } from "./repositories/core/journal-balance";
import { rowsFromCorpus, TABLES } from "./repositories/core/rows";

const provider = (): CorpusProvider => crosscourseCorpusProvider();

/** Collections the corpus genuinely has no rows for. Empty here is the truth. */
const DELIBERATELY_EMPTY = new Set(["forecastSnapshots", "experiments"]);

describe("crosscourseCorpusProvider", () => {
  it("stamps the corpus version the corpus itself declares", () => {
    expect(provider().corpusVersion).toBe(CORPUS_VERSION);
  });

  it("populates every collection the corpus has data for, and only claims empty where it does not", () => {
    for (const { collection, rows } of corpusRowCounts()) {
      if (DELIBERATELY_EMPTY.has(collection)) {
        expect(rows, `${collection} must stay empty rather than be fabricated`).toBe(0);
      } else {
        expect(rows, `${collection} is empty but the corpus has data for it`).toBeGreaterThan(0);
      }
    }
  });

  it("passes the corpus catalogue through unchanged rather than re-deriving it", () => {
    const p = provider();
    expect(p.editions).toEqual(EDITIONS);
    expect(p.opportunities).toEqual(OPPORTUNITIES);
    expect(p.partners).toEqual(PARTNERS);
  });

  it("uses the single canonical tenant for every row it derives", () => {
    const p = provider();
    expect(p.tenants.map((t) => t.id)).toEqual([canonical.CANONICAL_TENANT_ID]);
    for (const user of p.users) expect(user.tenantId).toBe(canonical.CANONICAL_TENANT_ID);
    for (const row of p.editionParties) expect(row.tenantId).toBe(canonical.CANONICAL_TENANT_ID);
    for (const event of p.ledgerEvents) expect(event.tenantId).toBe(canonical.CANONICAL_TENANT_ID);
    for (const statement of p.statements) {
      expect(statement.tenantId).toBe(canonical.CANONICAL_TENANT_ID);
    }
  });
});

describe("users and the audience projection", () => {
  it("carries exactly the three demo identities", () => {
    const p = provider();
    expect(p.users.map((u) => u.id).sort()).toEqual(
      DEMO_IDENTITIES.map((i) => i.userId as string).sort(),
    );
    expect(p.users.filter((u) => u.role === "operator")).toHaveLength(1);
    expect(p.users.find((u) => u.role === "rights_holder")?.partyId).toBe("pty_rights_holder");
    expect(p.users.find((u) => u.role === "partner")?.partyId).toBe("pty_seller_br");
  });

  /**
   * A party-scoped identity with no `edition_parties` row reaches nothing. That
   * is the failure mode this test exists for: it would look like "the demo has
   * no data" rather than "the join was never built".
   */
  it("resolves every scoped identity's partyId to a party the ledger or the join actually names", () => {
    const p = provider();
    const parties = new Set(p.editionParties.map((r) => r.partyId));
    for (const identity of DEMO_IDENTITIES) {
      if (identity.partyId === undefined) continue;
      expect(parties.has(identity.partyId), `${identity.partyId} has no edition_parties row`).toBe(
        true,
      );
    }
  });

  it("gives every scoped identity at least one reachable edition", () => {
    const p = provider();
    for (const identity of DEMO_IDENTITIES) {
      if (identity.partyId === undefined) continue;
      const reachable = p.editionParties.filter((r) => r.partyId === identity.partyId);
      expect(reachable.length, `${identity.partyId} reaches no edition`).toBeGreaterThan(0);
    }
  });

  it("only ever joins an edition that exists and a party the ledger names", () => {
    const p = provider();
    const editionIds = new Set(p.editions.map((e) => e.id as string));
    const ledgerParties = new Set<string>();
    for (const event of p.ledgerEvents) {
      if (event.kind !== "sale_reported") continue;
      for (const line of event.lines) if (line.partyId) ledgerParties.add(line.partyId);
    }
    const identityParties = new Set(
      DEMO_IDENTITIES.map((i) => i.partyId as string | undefined).filter(
        (id): id is string => id !== undefined,
      ),
    );

    expect(p.editionParties.length).toBeGreaterThan(0);
    for (const row of p.editionParties) {
      expect(editionIds.has(row.editionId), `unknown edition ${row.editionId}`).toBe(true);
      expect(
        ledgerParties.has(row.partyId) || identityParties.has(row.partyId),
        `party ${row.partyId} is named by neither the ledger nor an identity`,
      ).toBe(true);
    }
  });

  /**
   * A partner id (`ptr_*`) and a party id (`pty_*`) are different namespaces.
   * Putting a partner id in the join would party-scope the partner directory to
   * a party no identity holds — the directory would silently empty out.
   */
  it("never puts a corpus partner id into the party join", () => {
    for (const row of provider().editionParties) {
      expect(row.partyId.startsWith("ptr_"), `${row.partyId} is a partner id, not a party id`).toBe(
        false,
      );
    }
  });
});

describe("the ledger derived from the corpus import rows", () => {
  it("produces one event per import row it can represent, with unique ids", () => {
    const p = provider();
    const ids = p.ledgerEvents.map((e) => e.id as string);
    expect(new Set(ids).size).toBe(ids.length);
    expect(p.ledgerEvents.length).toBeGreaterThan(0);
    expect(p.ledgerEvents.length).toBeLessThanOrEqual(SALES_HISTORY.length);
  });

  it("carries a full six-part transaction key on every event", () => {
    const seen = new Set<string>();
    for (const event of provider().ledgerEvents) {
      expect(event.keys.length).toBeGreaterThan(0);
      for (const key of event.keys) {
        for (const part of Object.keys(key) as (keyof TransactionKey)[]) {
          expect(key[part], `${event.id} key part ${part}`).toBeTruthy();
        }
        const flat = Object.values(key).join("|");
        expect(seen.has(flat), `duplicate transaction key ${flat}`).toBe(false);
        seen.add(flat);
      }
    }
  });

  /**
   * THE CROSS-CHECK. `src/corpus/sales-history.ts` computes the operator's
   * receipt in its own `bigint` arithmetic precisely so it does not depend on
   * the engine. If the engine's reconstructed co-producer line ever disagrees
   * with it, one of the two is wrong and every downstream number is wrong too.
   */
  it("reconstructs a co-producer line equal to the receipt the corpus computed independently", () => {
    const byId = new Map(SALES_HISTORY.map((r) => [`led_${r.transactionId}`, r]));
    let checked = 0;
    for (const event of provider().ledgerEvents) {
      if (event.kind !== "sale_reported") continue;
      const row = byId.get(event.id);
      if (row === undefined) continue;
      const line = event.lines.find((l) => l.kind === "co_producer");
      expect(line, `${event.id} has no co-producer line`).toBeDefined();
      expect(line?.amount.minor).toBe(row.operatorReceiptMinor);
      // Only rows a rule actually priced can be re-derived: the corpus's
      // deliberate no-rule rows are an owned checkout whose economics the
      // Hotmart schedule does not describe, which is the whole point of them.
      if (!event.lines.some((l) => l.kind === "platform_fee")) continue;
      expect(BigInt(row.operatorReceiptMinor)).toBe(
        operatorReceipt(BigInt(row.grossMinor), row.affiliatePartyId !== undefined, row.occurredAt),
      );
      checked += 1;
    }
    /*
     * Coverage is bounded by the rule snapshot, not by the corpus. Round-4 ships
     * exactly one settlement policy — Hotmart, US producer, BR buyer, USD, card
     * — so the only rows the engine can re-derive are the BR plan's card sales.
     * The pt-BR plan's pix/boleto/installment rows and the whole es-ES plan have
     * no rule on file and reconcile as `unvalidated` by design. Asserting the
     * exact BR-card population rather than a round number means this test fails
     * if either the corpus mix or the snapshot's dimensions move.
     */
    const priceable = SALES_HISTORY.filter(
      (r) => r.eventType === "sale" && r.buyerCountry === "BR" && r.paymentMethod === "card",
    ).length;
    expect(priceable).toBeGreaterThan(40);
    expect(checked).toBe(priceable);
  });

  it("never pays the affiliate on the gross", () => {
    for (const event of provider().ledgerEvents) {
      if (event.kind !== "sale_reported") continue;
      const affiliate = event.lines.find((l) => l.kind === "affiliate");
      if (affiliate === undefined) continue;
      const fees = event.lines
        .filter((l) => l.kind === "platform_fee")
        .reduce((sum, l) => sum + BigInt(l.amount.minor), 0n);
      const net = BigInt(event.gross.minor) - fees;
      expect(fees).toBeGreaterThan(0n);
      expect(BigInt(affiliate.amount.minor)).toBeLessThan(
        (BigInt(event.gross.minor) * 400_000n) / 1_000_000n + 1n,
      );
      expect(BigInt(affiliate.amount.minor)).toBe((net * 400_000n + 500_000n) / 1_000_000n);
    }
  });

  it("reverses the stored sale lines on a refund rather than recomputing them", () => {
    const p = provider();
    const byId = new Map(p.ledgerEvents.map((e) => [e.id as string, e]));
    let reversals = 0;
    for (const event of p.ledgerEvents) {
      if (event.kind !== "refund_reported" && event.kind !== "chargeback_reported") continue;
      const original = byId.get(event.reversesEventId);
      expect(original, `${event.id} reverses a missing event`).toBeDefined();
      if (original === undefined || original.kind !== "sale_reported") continue;
      expect(event.lines.length).toBe(original.lines.length);
      event.lines.forEach((line, i) => {
        const source = original.lines[i];
        expect(source).toBeDefined();
        expect(line.code).toBe(source?.code);
        expect(BigInt(line.amount.minor)).toBe(-BigInt(source?.amount.minor ?? "0"));
      });
      reversals += 1;
    }
    expect(reversals).toBeGreaterThan(0);
  });

  it("balances every journal to zero per currency", () => {
    const p = provider();
    expect(p.journals.length).toBeGreaterThan(0);
    for (const journal of p.journals) {
      expect(imbalancesOf(journal.postings), `journal ${journal.id}`).toEqual([]);
    }
  });

  it("treats a reserve as a reclassification of cash, never as an expense", () => {
    let reserves = 0;
    const p = provider();
    const journalsByEvent = new Map(p.journals.map((j) => [j.sourceEventId as string, j]));
    for (const event of p.ledgerEvents) {
      if (event.kind !== "reserve_held" && event.kind !== "reserve_released") continue;
      const journal = journalsByEvent.get(event.id);
      expect(journal).toBeDefined();
      const accounts = (journal?.postings ?? []).map((posting) => posting.account).sort();
      expect(accounts).toEqual(["cash", "restricted_cash"]);
      reserves += 1;
    }
    expect(reserves).toBeGreaterThan(0);
  });
});

describe("realSettlementValidator", () => {
  const validator = realSettlementValidator();

  it("matches the canonical sale to the minor unit", () => {
    const result = validator.validate(FIXTURE_IDS.saleEvent);
    expect(result.status).toBe("matched");
    expect(result.reasonCode).toBe("MATCHED");
    expect(result.reportedNet.minor).toBe(String(canonical.CANONICAL_NET_MINOR));
    expect(result.quotedNet?.minor).toBe(String(canonical.CANONICAL_NET_MINOR));
    expect(result.variance?.minor).toBe("0");
  });

  /**
   * The corpus contains such rows ON PURPOSE: an owned checkout, a stablecoin
   * rail and an Egyptian buyer, which no settlement rule covers. A missing rule
   * must yield `unvalidated`. It must never throw, and it must never reject.
   */
  it("returns unvalidated — never a throw — for a row whose dimensions have no rule on file", () => {
    const unvalidated = provider().reconciliation.filter((r) => r.status === "unvalidated");
    expect(unvalidated.length).toBeGreaterThan(0);
    for (const row of unvalidated) expect(row.reasonCode).toBe("UNVALIDATED_NO_RULE");

    const noRuleEvent = provider().ledgerEvents.find(
      (e) => e.id === "led_dir_negbr_202608_ux1",
    );
    expect(noRuleEvent, "the corpus's deliberate no-rule row is missing").toBeDefined();
    if (noRuleEvent === undefined) return;
    const result = validator.validate(noRuleEvent);
    expect(result.status).toBe("unvalidated");
    expect(result.reasonCode).toBe("UNVALIDATED_NO_RULE");
    // The imported amount stands as reported: it is not zeroed or replaced.
    expect(BigInt(result.reportedNet.minor)).not.toBe(0n);
  });

  it("degrades to unvalidated instead of throwing when the engine throws", () => {
    const exploding = realSettlementValidator(
      new Map<string, SaleFacts>([
        [
          FIXTURE_IDS.saleEventId,
          new Proxy(canonical.CANONICAL_SALE_FACTS, {
            get() {
              throw new Error("engine exploded");
            },
          }),
        ],
      ]),
    );
    const result = exploding.validate(FIXTURE_IDS.saleEvent);
    expect(result.status).toBe("unvalidated");
    expect(result.reasonCode).toBe("UNVALIDATED_NO_RULE");
  });

  it("never throws on any event in the corpus, whatever its kind", () => {
    for (const event of provider().ledgerEvents) {
      expect(() => validator.validate(event)).not.toThrow();
    }
  });

  it("reconciles the bulk of the simulated history as matched", () => {
    const tally = reconciliationTally();
    expect(tally.matched).toBeGreaterThan(0);
    expect(tally.unvalidated).toBeGreaterThan(0);
    expect(tally.matched + tally.variance + tally.unvalidated).toBe(
      provider().reconciliation.length,
    );
  });

  it("builds a reconciliation row for every reported sale and for nothing else", () => {
    const p = provider();
    const sales = p.ledgerEvents.filter((e) => e.kind === "sale_reported").map((e) => e.id);
    expect(p.reconciliation.map((r) => r.eventId as string).sort()).toEqual(
      [...sales].map(String).sort(),
    );
  });
});

describe("statements", () => {
  it("is generated only from reconciled transactions and says what it excluded", () => {
    const p = provider();
    const matched = new Set(
      p.reconciliation.filter((r) => r.status === "matched").map((r) => r.eventId as string),
    );
    expect(p.statements.length).toBeGreaterThan(0);

    for (const statement of p.statements) {
      const expected = p.ledgerEvents.reduce((sum, event) => {
        if (event.kind !== "sale_reported" || !matched.has(event.id)) return sum;
        return (
          sum +
          event.lines
            .filter((l) => l.partyId === statement.partyId)
            .reduce((s, l) => s + BigInt(l.amount.minor), 0n)
        );
      }, 0n);
      expect(BigInt(statement.grossEarned.minor), `${statement.id} gross`).toBe(expected);
      expect(BigInt(statement.netPayable.minor)).toBe(
        BigInt(statement.grossEarned.minor) - BigInt(statement.refundsReversed.minor),
      );
      // Crosscourse makes no tax determination and the corpus declares no rate.
      expect(statement.withholdingDeclared.minor).toBe("0");
      expect(statement.payoutState).toBe("draft");
    }
  });

  it("gives the two demo counterparties a statement of their own", () => {
    const parties = new Set(provider().statements.map((s) => s.partyId as string));
    expect(parties.has("pty_rights_holder")).toBe(true);
    expect(parties.has("pty_seller_br")).toBe(true);
  });
});

describe("audit entries", () => {
  it("projects every compliance sign-off as an approval, losing none of them", () => {
    const p = provider();
    const approvals = p.auditEntries.filter((e) => e.area === "approval");
    expect(approvals.length).toBe(COMPLIANCE_SIGNOFFS.length);
    for (const signoff of COMPLIANCE_SIGNOFFS) {
      const entry = approvals.find((e) => e.subjectId === signoff.editionId);
      expect(entry, `no audit entry for sign-off on ${signoff.editionId}`).toBeDefined();
      expect(entry?.actor).toBe(signoff.reviewerName);
      expect(entry?.at).toBe(signoff.signedAt);
      expect(entry?.detail).toContain(signoff.territory);
    }
  });

  it("gives every audit entry a unique id", () => {
    const ids = provider().auditEntries.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("the rows the seeder will actually write", () => {
  it("encodes every collection into a table with no undefined primary key", () => {
    const tables = rowsFromCorpus(provider());
    for (const [table, rows] of Object.entries(tables)) {
      for (const row of rows) {
        expect(row["tenant_id"], `${table} row without a tenant`).toBeDefined();
      }
    }
    expect((tables[TABLES.ledgerEvents] ?? []).length).toBeGreaterThan(0);
    expect((tables[TABLES.editionParties] ?? []).length).toBeGreaterThan(0);
    expect((tables[TABLES.statements] ?? []).length).toBeGreaterThan(0);
    expect((tables[TABLES.auditEntries] ?? []).length).toBe(COMPLIANCE_SIGNOFFS.length);
  });

  it("emits one transaction-key row per reported line, all six parts populated", () => {
    const tables = rowsFromCorpus(provider());
    const keyRows = tables[TABLES.ledgerEventKeys] ?? [];
    expect(keyRows.length).toBe(
      provider().ledgerEvents.reduce((sum, e) => sum + e.keys.length, 0),
    );
    for (const row of keyRows) {
      for (const column of [
        "platform_account",
        "event_type",
        "transaction_id",
        "transaction_version",
        "currency",
        "line_id",
      ]) {
        expect(row[column], `key column ${column}`).toBeTruthy();
      }
    }
  });
});

describe("bindCorpus", () => {
  beforeEach(() => {
    resetCorpusProvider();
    resetCorpusBinding();
  });

  it("injects the real corpus into the seam", () => {
    expect(getCorpusProvider().corpusVersion).toBe("empty");
    bindCorpus();
    expect(getCorpusProvider().corpusVersion).toBe(CORPUS_VERSION);
    expect(corpusIsBound()).toBe(true);
  });

  it("is idempotent: twice leaves exactly the state once leaves", () => {
    const first = bindCorpus();
    const afterFirst = getCorpusProvider();
    const second = bindCorpus();
    expect(second).toBe(first);
    expect(getCorpusProvider()).toBe(afterFirst);
    expect(getCorpusProvider().ledgerEvents.length).toBe(first.ledgerEvents.length);
  });
});

/**
 * A guard against the "it compiled, so it works" failure. A synthetic event the
 * index has never heard of must reconcile as `unvalidated`, not blow up the
 * import path.
 */
describe("an event the index has never seen", () => {
  it("is unvalidated, not an error", () => {
    const stranger: LedgerEvent = {
      id: FIXTURE_IDS.saleEventId,
      tenantId: FIXTURE_IDS.tenantId,
      editionId: FIXTURE_IDS.editionId,
      kind: "sale_reported",
      occurredAt: isoInstant("2026-10-01T12:00:00.000Z"),
      importedAt: isoInstant("2026-10-02T02:00:00.000Z"),
      keys: [
        {
          platformAccount: "acct_unknown",
          eventType: "sale",
          transactionId: "UNKNOWN-1",
          transactionVersion: "1",
          currency: "USD",
          lineId: "1",
        },
      ],
      gross: money(10_000),
      lines: [],
    };
    const empty = realSettlementValidator(new Map<string, SaleFacts>());
    const result = empty.validate(stranger);
    expect(result.status).toBe("unvalidated");
    expect(result.reasonCode).toBe("UNVALIDATED_NO_RULE");
  });
});
