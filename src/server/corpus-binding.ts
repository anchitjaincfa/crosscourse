/**
 * THE CORPUS SEAM, CLOSED.
 *
 * `src/server/corpus-provider.ts` deliberately never imports `@/corpus`: the
 * storage workstream had to be buildable on a branch where the corpus did not
 * exist yet. This module is the one place that knows about both sides. It reads
 * `@/corpus` and `@/engine/rules` and produces the `CorpusProvider` and the
 * `SettlementValidator` those seams expect.
 *
 * Three rules govern everything below.
 *
 *  1. NOTHING IS INVENTED. Every row comes from `@/corpus`, from the three demo
 *     identities in `./auth/identities`, or from the frozen canonical fixture in
 *     `@/contracts`. Where the corpus genuinely has no data for a field of
 *     `CorpusProvider`, the field is an empty array and a comment says why.
 *
 *  2. IMPORTED AMOUNTS ARE AUTHORITATIVE. The corpus records `grossMinor` and
 *     `operatorReceiptMinor` per transaction; the settlement engine only ever
 *     explains them. A row whose dimensions have no rule on file yields
 *     `unvalidated` / `UNVALIDATED_NO_RULE` — never a throw, never a rejection.
 *
 *  3. NO FLOATING POINT ON A MONEY PATH. Amounts move as minor-unit decimal
 *     strings and are computed by the engine in `bigint`.
 *
 * WHAT THE CORPUS DOES NOT CONTAIN, and why each gap is honest rather than a
 * missing mapping:
 *
 *  - `tenants` / `users`: the corpus is a catalogue, not an identity store. The
 *    single tenant id is `canonical.CANONICAL_TENANT_ID` (which `@/corpus` also
 *    uses) and the three users are exactly `DEMO_IDENTITIES`.
 *  - `editionParties`: not stated as rows. Derived below from the parties the
 *    corpus's own transaction history names, plus the producer party the
 *    settlement engine fixes.
 *  - `ledgerEvents` / `journals` / `reconciliation` / `statements`: the corpus
 *    ships `SALES_HISTORY`, which is `ImportRow[]` — the shape a platform report
 *    arrives in, not the shape the ledger stores. Converting one to the other is
 *    exactly this module's job.
 *  - `forecastSnapshots` / `experiments`: EMPTY, deliberately. A frozen snapshot
 *    carries an engine version, a canonical input digest and a sha256; producing
 *    one here would mean fabricating a digest for a forecast nobody ran. The
 *    forecast surface freezes real ones. The corpus states no experiments at all.
 *  - `auditEntries`: the corpus records no operator actions, so there is no
 *    change history to project. What it DOES record with an actor, a subject and
 *    an instant is `COMPLIANCE_SIGNOFFS`, which is projected here into the
 *    `approval` area. See the note on that function.
 */
import {
  asId,
  canonical,
  isoInstant,
  money,
  type AuditEntry,
  type EditionId,
  type JournalEntry,
  type JournalPosting,
  type LedgerEvent,
  type LedgerEventId,
  type Money,
  type PartnerRole,
  type Ppm,
  type ReconciliationResult,
  type SaleFacts,
  type SettlementLine,
  type Statement,
  type StatementLine,
  type TenantId,
  type TransactionKey,
} from "@/contracts";
import type { ImportRow } from "@/contracts/schemas";
import {
  ASSET_CLEARANCES,
  ASSUMPTION_SETS,
  COMPLIANCE_SIGNOFFS,
  CORPUS_VERSION,
  COURSES,
  EDITIONS,
  MARKETS,
  OFFER_OWNERSHIP,
  OPPORTUNITIES,
  OWNERSHIP_BY_EDITION,
  PARTNERS,
  PIPELINE_STAGE_ROWS,
  REVIEWERS,
  RIGHTS_DECLARATIONS,
  SALES_HISTORY,
  SOURCE_ASSETS,
  VOICE_CONSENTS,
} from "@/corpus";
import {
  DEFAULT_RULE_SNAPSHOT,
  PRODUCER_PARTY_ID,
  quoteUnderRule,
  reconcileImportedSale,
  tryResolve,
  type ReportedSettlement,
  type SettlementDimensions,
} from "@/engine/rules";
import { DEMO_IDENTITIES } from "./auth/identities";
import { FIXTURE_IDS } from "./corpus-fixture";
import {
  setCorpusProvider,
  type CorpusEditionParty,
  type CorpusProvider,
  type CorpusTenant,
  type CorpusUser,
} from "./corpus-provider";
import {
  UNVALIDATED_VALIDATOR,
  failSoft,
  type SettlementValidator,
} from "./reconciliation-provider";

/* ------------------------------------------------------------- vocabulary */

const TENANT = canonical.CANONICAL_TENANT_ID;
const TENANT_ID: TenantId = asId<"Tenant">(TENANT);

/**
 * The co-producer share and the party that takes it are NOT re-declared here.
 * They are read off the frozen canonical fixture, which is the one place the
 * whole build agrees on them. The corpus's `sales-history.ts` reimplements the
 * same 600_000 ppm in its own `bigint` arithmetic, on purpose, so the two can
 * be cross-checked — `corpus-binding.test.ts` does exactly that.
 */
const OPERATOR_CO_PRODUCER = canonical.CANONICAL_SALE_FACTS.coProducers[0];
const OPERATOR_PARTY_ID: string = OPERATOR_CO_PRODUCER?.partyId ?? "pty_operator";
const OPERATOR_SHARE_PPM: Ppm = OPERATOR_CO_PRODUCER?.ratePpm ?? 600_000;

/**
 * The producer country is not on `ImportRow`. It is not guessed: it is the
 * producer country of the canonical sale, which is the only producer country
 * any settlement rule in `DEFAULT_RULE_SNAPSHOT` is keyed on.
 */
const PRODUCER_COUNTRY: string = canonical.CANONICAL_SALE_FACTS.producerCountry;
const PRODUCT_TYPE = "digital_course" as const;

/**
 * Platform, from the corpus's own account naming. `acct_hotmart_*` is a Hotmart
 * account and `acct_direct_owned` is the operator's own checkout; those are the
 * only two account families `sales-history.ts` emits. An unrecognised account
 * resolves to `direct`, for which no settlement rule exists — so an unknown
 * account degrades to `unvalidated` rather than being priced under a rule that
 * does not apply to it.
 */
function platformOf(platformAccount: string): SaleFacts["platform"] {
  if (platformAccount.startsWith("acct_hotmart")) return "hotmart";
  if (platformAccount.startsWith("acct_udemy")) return "udemy";
  return "direct";
}

/** Deterministic ids, derived from the transaction id the corpus already fixed. */
const eventIdOf = (row: ImportRow): LedgerEventId =>
  asId<"LedgerEvent">(`led_${row.transactionId}`);
const journalIdOf = (row: ImportRow) => asId<"Journal">(`jrn_${row.transactionId}`);

/* ------------------------------------------------------------ sale facts */

const dimensionsOf = (facts: SaleFacts): SettlementDimensions => ({
  platform: facts.platform,
  productType: facts.productType,
  producerCountry: facts.producerCountry,
  buyerCountry: facts.buyerCountry,
  currency: facts.currency,
  paymentMethod: facts.paymentMethod,
});

/**
 * `SaleFacts` for one imported row.
 *
 * Note the asymmetry with `LedgerEvent`: a ledger event records what happened
 * and to whom, but carries no platform, no buyer country and no payment method.
 * Those three are settlement DIMENSIONS, and without them no rule can be
 * resolved. That is why `realSettlementValidator` is built over an index keyed
 * by event id rather than reading the event alone — see its comment.
 */
function saleFactsOf(row: ImportRow): SaleFacts {
  return {
    platform: platformOf(row.platformAccount),
    productType: PRODUCT_TYPE,
    producerCountry: PRODUCER_COUNTRY,
    buyerCountry: row.buyerCountry,
    currency: row.currency,
    paymentMethod: row.paymentMethod,
    occurredAt: isoInstant(row.occurredAt),
    gross: money(absMinor(row.grossMinor), row.currency),
    ...(row.affiliatePartyId === undefined
      ? {}
      : { affiliate: { partyId: row.affiliatePartyId } }),
    coProducers: [{ partyId: OPERATOR_PARTY_ID, ratePpm: OPERATOR_SHARE_PPM }],
  };
}

/** Absolute value of a minor-unit decimal string, as a string. bigint only. */
function absMinor(minor: string): string {
  const v = BigInt(minor);
  return (v < 0n ? -v : v).toString();
}

const negateLine = (line: SettlementLine): SettlementLine => ({
  ...line,
  amount: money(-BigInt(line.amount.minor), line.amount.currency),
});

/**
 * The settlement lines a sale row reports.
 *
 * `ImportRow` states the gross and the operator's receipt but not the fee/
 * affiliate/producer decomposition, so the decomposition is reconstructed under
 * the rule in force on the transaction date. When no rule resolves — the corpus
 * contains such rows on purpose (an owned checkout, a stablecoin rail, an
 * Egyptian buyer) — the ONLY line stated by the corpus is the operator's
 * receipt, and that is the only line emitted. The row still imports; it simply
 * reconciles as `unvalidated`.
 */
function saleLinesOf(row: ImportRow): readonly SettlementLine[] {
  const facts = saleFactsOf(row);
  const rule = tryResolve(DEFAULT_RULE_SNAPSHOT, dimensionsOf(facts), facts.occurredAt);
  if (rule !== null) {
    try {
      return quoteUnderRule(facts, rule).lines;
    } catch {
      // Fall through: a rule that cannot price this row is a missing rule.
    }
  }
  return [
    {
      kind: "co_producer",
      code: "co_producer_share",
      partyId: OPERATOR_PARTY_ID,
      amount: money(absMinor(row.operatorReceiptMinor), row.currency),
    },
  ];
}

/**
 * One TransactionKey per reported line is the contract. The corpus's
 * `ImportRow` is one row per transaction — it reports a single line — so each
 * event carries exactly one key, with `lineId` "1". All six components are
 * populated from the row; `transactionId` alone is never the key.
 */
const keyOf = (row: ImportRow): TransactionKey => ({
  platformAccount: row.platformAccount,
  eventType: row.eventType,
  transactionId: row.transactionId,
  transactionVersion: row.transactionVersion,
  currency: row.currency,
  lineId: "1",
});

/* -------------------------------------------------------- ledger events */

/** Import instant. The corpus states occurrence, not ingestion; they coincide. */
const importedAtOf = (row: ImportRow) => isoInstant(row.occurredAt);

interface BuiltLedger {
  readonly events: readonly LedgerEvent[];
  readonly journals: readonly JournalEntry[];
  /** event id -> the facts that produced it. The settlement-validation index. */
  readonly factsByEventId: ReadonlyMap<string, SaleFacts>;
  /** event id -> the row it came from, for reported-settlement reconstruction. */
  readonly rowByEventId: ReadonlyMap<string, ImportRow>;
}

function buildLedger(): BuiltLedger {
  const events: LedgerEvent[] = [];
  const journals: JournalEntry[] = [];
  const factsByEventId = new Map<string, SaleFacts>();
  const rowByEventId = new Map<string, ImportRow>();
  /** Stored sale lines, so a refund reverses them rather than recomputing. */
  const saleLinesByTxId = new Map<string, readonly SettlementLine[]>();
  const saleEventIdByTxId = new Map<string, LedgerEventId>();

  for (const row of SALES_HISTORY) {
    const id = eventIdOf(row);
    const editionId = asId<"Edition">(row.editionId);
    const occurredAt = isoInstant(row.occurredAt);
    const base = {
      id,
      tenantId: TENANT_ID,
      editionId,
      occurredAt,
      importedAt: importedAtOf(row),
      keys: [keyOf(row)] as const,
    };
    rowByEventId.set(id, row);

    if (row.eventType === "sale") {
      const lines = saleLinesOf(row);
      saleLinesByTxId.set(row.transactionId, lines);
      saleEventIdByTxId.set(row.transactionId, id);
      factsByEventId.set(id, saleFactsOf(row));
      events.push({
        ...base,
        kind: "sale_reported",
        gross: money(absMinor(row.grossMinor), row.currency),
        lines,
      });
      journals.push(
        journalOf(row, editionId, id, "Reported sale, operator co-producer share", [
          { account: "receivable", amount: receipt(row) },
          { account: "revenue", amount: negate(receipt(row)) },
        ]),
      );
      continue;
    }

    if (row.eventType === "refund" || row.eventType === "chargeback") {
      const originalTxId = row.reversesTransactionId;
      const reversesEventId =
        originalTxId === undefined ? undefined : saleEventIdByTxId.get(originalTxId);
      if (originalTxId === undefined || reversesEventId === undefined) {
        // A reversal with no stored original cannot reverse stored lines, and
        // recomputing them under current rules is exactly what the ledger
        // contract forbids. Skip it rather than invent the reversal.
        continue;
      }
      // A refund REVERSES THE STORED ORIGINAL LINES. It never recomputes them.
      const original = saleLinesByTxId.get(originalTxId) ?? [];
      events.push({
        ...base,
        kind: row.eventType === "refund" ? "refund_reported" : "chargeback_reported",
        reversesEventId,
        lines: original.map(negateLine),
      });
      journals.push(
        journalOf(
          row,
          editionId,
          id,
          row.eventType === "refund"
            ? "Refund inside the guarantee window, reversing the stored sale"
            : "Chargeback, reversing the stored sale",
          [
            { account: "revenue", amount: receipt(row) },
            { account: "receivable", amount: negate(receipt(row)) },
          ],
        ),
      );
      continue;
    }

    // reserve_hold / reserve_release. A reserve RECLASSIFIES available cash to
    // restricted cash. It is not an expense and does not change contribution.
    const held = row.eventType === "reserve_hold";
    const amount = money(absMinor(row.operatorReceiptMinor), row.currency);
    events.push({
      ...base,
      kind: held ? "reserve_held" : "reserve_released",
      amount,
    });
    journals.push(
      journalOf(
        row,
        editionId,
        id,
        held
          ? "Platform reserve held: available cash reclassified as restricted"
          : "Platform reserve released: restricted cash reclassified as available",
        held
          ? [
              { account: "restricted_cash", amount },
              { account: "cash", amount: negate(amount) },
            ]
          : [
              { account: "restricted_cash", amount: negate(amount) },
              { account: "cash", amount },
            ],
      ),
    );
  }

  return { events, journals, factsByEventId, rowByEventId };
}

/** The operator's own receipt from a row, as a positive Money. */
const receipt = (row: ImportRow): Money =>
  money(absMinor(row.operatorReceiptMinor), row.currency);

const negate = (m: Money): Money => money(-BigInt(m.minor), m.currency);

function journalOf(
  row: ImportRow,
  editionId: EditionId,
  sourceEventId: LedgerEventId,
  narrative: string,
  postings: readonly JournalPosting[],
): JournalEntry {
  return {
    id: journalIdOf(row),
    tenantId: TENANT_ID,
    editionId,
    sourceEventId,
    occurredAt: isoInstant(row.occurredAt),
    narrative,
    postings,
  };
}

/* ------------------------------------------------- settlement validation */

/**
 * The real settlement validator, built on `src/engine/rules`.
 *
 * A `SettlementValidator` is handed a `LedgerEvent`, and a `LedgerEvent` does
 * NOT carry the settlement dimensions (platform, buyer country, payment
 * method). That is a genuine gap in the frozen contract, not an oversight here:
 * without those three no rule can be resolved from an event alone. So the
 * validator closes over an index built from the same corpus rows that produced
 * the events, and an event that is not in the index is treated exactly like a
 * missing rule.
 *
 * The asymmetry the contract demands is honoured exactly:
 *   - a missing rule  -> `unvalidated` / `UNVALIDATED_NO_RULE`
 *   - a throwing engine -> `unvalidated` (via `failSoft`)
 *   - never a throw, never a rejected import.
 */
export function realSettlementValidator(
  index: ReadonlyMap<string, SaleFacts> = corpusSaleFactsIndex(),
): SettlementValidator {
  return failSoft({
    validate(event) {
      if (event.kind !== "sale_reported") {
        // Only a reported sale has a settlement to quote. Reversals reverse
        // stored lines and reserves reclassify cash; neither is priced.
        return UNVALIDATED_VALIDATOR.validate(event);
      }
      const facts = index.get(event.id);
      if (facts === undefined) return UNVALIDATED_VALIDATOR.validate(event);
      const reported: ReportedSettlement = {
        eventId: event.id,
        occurredAt: event.occurredAt,
        importedAt: event.importedAt,
        gross: event.gross,
        lines: event.lines,
      };
      return reconcileImportedSale(facts, reported, DEFAULT_RULE_SNAPSHOT);
    },
  });
}

/**
 * The event-id -> `SaleFacts` index: the corpus's own transaction history, plus
 * the ONE canonical sale from `@/contracts`.
 *
 * The canonical entry is not decoration. `FIXTURE_CORPUS` carries the single
 * hand-verified settlement in this build (gross 10000, affiliate on the NET at
 * 3564, operator 3208, producer residual 2138), and it is the row every branch
 * must keep green. Including its facts here means the anti-drift fixture is
 * validated through the same seam production uses, rather than through a
 * parallel code path that could quietly disagree with it.
 *
 * Built once and memoised: it walks the whole simulated history.
 */
let factsIndex: ReadonlyMap<string, SaleFacts> | null = null;

export function corpusSaleFactsIndex(): ReadonlyMap<string, SaleFacts> {
  if (factsIndex === null) {
    const index = new Map<string, SaleFacts>(buildCorpus().ledger.factsByEventId);
    index.set(FIXTURE_IDS.saleEventId, canonical.CANONICAL_SALE_FACTS);
    factsIndex = index;
  }
  return factsIndex;
}

/* -------------------------------------------------------- edition parties */

/**
 * The audience-projection join, derived rather than invented.
 *
 * Three sources, all of them facts already on file:
 *   - the producer/rights-holder party is fixed by the settlement engine
 *     (`PRODUCER_PARTY_ID`) and takes the residual on every sale, so it plays
 *     `rights_holder` on every edition in this single-tenant corpus;
 *   - the operator is the producer of record on every edition per
 *     `OFFER_OWNERSHIP`, and takes the co-producer share on every sale;
 *   - a seller/affiliate party appears on an edition only where the corpus's
 *     transaction history actually names one (`affiliatePartyId`).
 *
 * Corpus `Partner` rows (`ptr_*`) are deliberately NOT rows here. A partner id
 * and a party id are different namespaces — the ledger names `pty_*` parties
 * and no `Partner` row carries one — and adding `ptr_*` rows would silently
 * party-scope the partner directory to parties no identity holds.
 */
function buildEditionParties(events: readonly LedgerEvent[]): readonly CorpusEditionParty[] {
  const seen = new Set<string>();
  const rows: CorpusEditionParty[] = [];
  const add = (editionId: string, partyId: string, partyRole: PartnerRole): void => {
    const key = `${editionId}|${partyId}|${partyRole}`;
    if (seen.has(key)) return;
    seen.add(key);
    rows.push({ tenantId: TENANT, editionId, partyId, partyRole });
  };

  for (const edition of EDITIONS) {
    add(edition.id, PRODUCER_PARTY_ID, "rights_holder");
    add(edition.id, OPERATOR_PARTY_ID, "co_producer");
  }

  for (const event of events) {
    if (event.kind !== "sale_reported") continue;
    for (const line of event.lines) {
      if (line.partyId === undefined) continue;
      if (line.kind === "affiliate") add(event.editionId, line.partyId, "affiliate");
      if (line.kind === "co_producer") add(event.editionId, line.partyId, "co_producer");
      if (line.kind === "producer") add(event.editionId, line.partyId, "rights_holder");
    }
  }

  return rows;
}

/* -------------------------------------------------------------- statements */

/**
 * Party display names.
 *
 * The demo identities name two of the four ledger parties. `pty_operator` is
 * the producer of record every `OFFER_OWNERSHIP` row states. Any other party
 * the ledger names has no legal entity on file in the corpus, so its statement
 * is headed by its party id rather than by a name nobody declared.
 */
function partyNameOf(partyId: string, editionId: string | undefined): string {
  const identity = DEMO_IDENTITIES.find((i) => i.partyId === partyId);
  if (identity) return identity.displayName;
  if (partyId === OPERATOR_PARTY_ID) {
    const ownership = editionId === undefined ? undefined : OWNERSHIP_BY_EDITION.get(editionId);
    return ownership?.producerOfRecord ?? "Crosscourse Operations (operator)";
  }
  const ownership = editionId === undefined ? undefined : OWNERSHIP_BY_EDITION.get(editionId);
  const local = ownership?.checkoutOwner;
  return local !== undefined && local !== "unassigned" ? local : partyId;
}

interface PartyTally {
  partyId: string;
  editionId: string | undefined;
  earned: bigint;
  reversed: bigint;
  eventCount: number;
  excluded: number;
  from: string;
  to: string;
}

/**
 * Statements, generated ONLY from reconciled transactions.
 *
 * A sale whose reconciliation is not `matched` is excluded from the earned
 * total and counted in `excludedUnreconciledCount`, which is the field that
 * makes the exclusion visible rather than silent. Reversals of a matched sale
 * reduce `refundsReversed`.
 *
 * `withholdingDeclared` is ZERO on every statement: the corpus contains no
 * `withholding_declared` rows, and Crosscourse makes no tax determination, so
 * declaring a rate nobody declared would be fabricating one.
 */
function buildStatements(
  events: readonly LedgerEvent[],
  reconciliation: readonly ReconciliationResult[],
): readonly Statement[] {
  const status = new Map(reconciliation.map((r) => [r.eventId as string, r.status]));
  const tallies = new Map<string, PartyTally>();

  const tallyFor = (partyId: string, editionId: string, at: string): PartyTally => {
    const existing = tallies.get(partyId);
    if (existing) {
      if (at < existing.from) existing.from = at;
      if (at > existing.to) existing.to = at;
      return existing;
    }
    const created: PartyTally = {
      partyId,
      editionId,
      earned: 0n,
      reversed: 0n,
      eventCount: 0,
      excluded: 0,
      from: at,
      to: at,
    };
    tallies.set(partyId, created);
    return created;
  };

  const reversedSale = new Map<string, string>();
  for (const event of events) {
    if (event.kind === "refund_reported" || event.kind === "chargeback_reported") {
      reversedSale.set(event.id, event.reversesEventId);
    }
  }

  for (const event of events) {
    if (event.kind === "sale_reported") {
      const matched = status.get(event.id) === "matched";
      for (const line of event.lines) {
        if (line.partyId === undefined) continue;
        const tally = tallyFor(line.partyId, event.editionId, event.occurredAt);
        if (!matched) {
          tally.excluded += 1;
          continue;
        }
        tally.earned += BigInt(line.amount.minor);
        tally.eventCount += 1;
      }
      continue;
    }
    if (event.kind === "refund_reported" || event.kind === "chargeback_reported") {
      const originalId = reversedSale.get(event.id);
      if (originalId === undefined || status.get(originalId) !== "matched") continue;
      for (const line of event.lines) {
        if (line.partyId === undefined) continue;
        const tally = tallyFor(line.partyId, event.editionId, event.occurredAt);
        // Lines are already negated on a reversal; refundsReversed is positive.
        tally.reversed += -BigInt(line.amount.minor);
      }
    }
  }

  const statements: Statement[] = [];
  for (const tally of [...tallies.values()].sort((a, b) => a.partyId.localeCompare(b.partyId))) {
    const gross = money(tally.earned);
    const reversedMoney = money(tally.reversed);
    const net = money(tally.earned - tally.reversed);
    const lines: StatementLine[] = [
      {
        label: "Earned on reconciled reported sales",
        account: "revenue",
        amount: gross,
        eventCount: tally.eventCount,
      },
    ];
    if (tally.reversed !== 0n) {
      lines.push({
        label: "Reversed by refunds and chargebacks",
        account: "refund_liability",
        amount: money(-tally.reversed),
        eventCount: 0,
      });
    }
    statements.push({
      id: asId<"Statement">(`stm_${tally.partyId}`),
      tenantId: TENANT_ID,
      partyId: asId<"Party">(tally.partyId),
      partyName: partyNameOf(tally.partyId, tally.editionId),
      periodFrom: isoInstant(tally.from),
      periodTo: isoInstant(tally.to),
      lines,
      grossEarned: gross,
      refundsReversed: reversedMoney,
      withholdingDeclared: money(0),
      netPayable: net,
      payoutState: "draft",
      excludedUnreconciledCount: tally.excluded,
    });
  }
  return statements;
}

/* ----------------------------------------------------------- audit entries */

/**
 * The corpus records no operator ACTIONS, so there is no change history to
 * project into `audit_entries`. What it does record with an actor, a subject
 * and an instant is `COMPLIANCE_SIGNOFFS` — a named reviewer signing off a
 * regulated-claims edition for a territory — and that is an `approval`.
 *
 * THIS IS A PROJECTION, NOT A HOME. `CorpusProvider` has no `complianceSignoffs`
 * field and the schema has no `compliance_signoffs` table, so the sign-off rows
 * would otherwise never reach the database at all. Both are cross-owned files
 * (`corpus-provider.ts`, `repositories/core/rows.ts`, `db/migrations`), so this
 * is reported rather than fixed here. The gates engine reads the sign-offs
 * straight from `@/corpus` and is unaffected either way.
 */
function buildAuditEntries(): readonly AuditEntry[] {
  return COMPLIANCE_SIGNOFFS.map((s) => ({
    id: `aud_${s.id}`,
    tenantId: TENANT,
    at: s.signedAt,
    actor: s.reviewerName,
    area: "approval" as const,
    action: "compliance_signoff",
    subjectId: s.editionId,
    detail:
      `Named reviewer sign-off for territory ${s.territory}` +
      `${s.reviewerId === undefined ? " (no reviewer record on file)" : ` (${s.reviewerId})`}` +
      `${s.note === undefined ? "" : `. ${s.note}`}` +
      " — a declaration, not a legal or regulatory determination.",
  }));
}

/* ------------------------------------------------------------- the provider */

interface BuiltCorpus {
  readonly provider: CorpusProvider;
  readonly ledger: BuiltLedger;
}

let built: BuiltCorpus | null = null;

function buildCorpus(): BuiltCorpus {
  if (built !== null) return built;

  const ledger = buildLedger();
  // The SAME validator the seam exposes, over this build's own facts index.
  // Not a second copy of the logic: two implementations of "did this settle as
  // quoted" is precisely the drift this codebase keeps paying for. The index is
  // passed explicitly, so the default argument (which would rebuild the corpus)
  // is never evaluated here.
  const validator = realSettlementValidator(ledger.factsByEventId);

  // Reconciliation exists for reported SALES. A reversal reverses stored lines
  // and a reserve reclassifies cash; neither is a settlement to quote, and
  // emitting `unvalidated` for them would be noise rather than information.
  const reconciliation: ReconciliationResult[] = [];
  for (const event of ledger.events) {
    if (event.kind !== "sale_reported") continue;
    reconciliation.push(validator.validate(event));
  }

  const tenants: readonly CorpusTenant[] = [
    // The corpus states no tenant NAME — it is a catalogue, not a workspace
    // directory — so the workspace name the app shell already uses is reused.
    { id: TENANT, name: "Crosscourse demo workspace" },
  ];

  const users: readonly CorpusUser[] = DEMO_IDENTITIES.map((identity) => ({
    id: identity.userId,
    tenantId: identity.tenantId,
    role: identity.role,
    ...(identity.partyId === undefined ? {} : { partyId: identity.partyId }),
    displayName: identity.displayName,
  }));

  const provider: CorpusProvider = {
    corpusVersion: CORPUS_VERSION,
    tenants,
    users,
    courses: COURSES,
    sourceAssets: SOURCE_ASSETS,
    markets: MARKETS,
    opportunities: OPPORTUNITIES,
    editions: EDITIONS,
    editionParties: buildEditionParties(ledger.events),
    pipelineStages: PIPELINE_STAGE_ROWS,
    rightsDeclarations: RIGHTS_DECLARATIONS,
    assetClearances: ASSET_CLEARANCES,
    voiceConsents: VOICE_CONSENTS,
    complianceSignoffs: COMPLIANCE_SIGNOFFS,
    offerOwnership: OFFER_OWNERSHIP,
    partners: PARTNERS,
    reviewers: REVIEWERS,
    assumptionSets: ASSUMPTION_SETS,
    // EMPTY, deliberately: a frozen snapshot carries an engine version, a
    // canonical input digest and a sha256. The corpus freezes none, and
    // fabricating a digest for a forecast nobody ran would be a lie with a
    // checksum on it. The forecast surface freezes real ones.
    forecastSnapshots: [],
    // EMPTY: the corpus states no experiments.
    experiments: [],
    ledgerEvents: ledger.events,
    journals: ledger.journals,
    reconciliation,
    statements: buildStatements(ledger.events, reconciliation),
    auditEntries: buildAuditEntries(),
  };

  built = { provider, ledger };
  return built;
}

/**
 * The Crosscourse corpus as a `CorpusProvider`.
 *
 * Memoised: building it walks the whole simulated transaction history and
 * quotes every sale through the rules engine. Pure — no I/O, no randomness.
 */
export function crosscourseCorpusProvider(): CorpusProvider {
  return buildCorpus().provider;
}

let bound = false;

/** Test seam: drops the memoised build so a test can rebuild from scratch. */
export function resetCorpusBinding(): void {
  built = null;
  factsIndex = null;
  bound = false;
}

/**
 * Wire the real corpus into the injected seam. Idempotent: calling it twice
 * leaves exactly the state calling it once does.
 */
export function bindCorpus(): CorpusProvider {
  const provider = crosscourseCorpusProvider();
  if (!bound) {
    setCorpusProvider(provider);
    bound = true;
  }
  return provider;
}

/** True once `bindCorpus()` has run in this process. */
export const corpusIsBound = (): boolean => bound;

/* ------------------------------------------------------------ row counting */

export interface CorpusRowCount {
  readonly collection: string;
  readonly rows: number;
}

/**
 * What the binding actually produced, per `CorpusProvider` collection. This is
 * the number the seeder will write; the admin page shows it beside the mode so
 * an empty table is legible as "the corpus has none" rather than "the seed
 * failed".
 */
export function corpusRowCounts(provider: CorpusProvider = crosscourseCorpusProvider()): readonly CorpusRowCount[] {
  const entries: readonly (readonly [string, readonly unknown[]])[] = [
    ["tenants", provider.tenants],
    ["users", provider.users],
    ["courses", provider.courses],
    ["sourceAssets", provider.sourceAssets],
    ["markets", provider.markets],
    ["opportunities", provider.opportunities],
    ["editions", provider.editions],
    ["editionParties", provider.editionParties],
    ["pipelineStages", provider.pipelineStages],
    ["rightsDeclarations", provider.rightsDeclarations],
    ["assetClearances", provider.assetClearances],
    ["voiceConsents", provider.voiceConsents],
    ["offerOwnership", provider.offerOwnership],
    ["partners", provider.partners],
    ["reviewers", provider.reviewers],
    ["assumptionSets", provider.assumptionSets],
    ["forecastSnapshots", provider.forecastSnapshots],
    ["experiments", provider.experiments],
    ["ledgerEvents", provider.ledgerEvents],
    ["journals", provider.journals],
    ["reconciliation", provider.reconciliation],
    ["statements", provider.statements],
    ["auditEntries", provider.auditEntries],
  ];
  return entries.map(([collection, rows]) => ({ collection, rows: rows.length }));
}

/** Reconciliation outcomes, counted. `unvalidated` is an outcome, not an error. */
export function reconciliationTally(
  provider: CorpusProvider = crosscourseCorpusProvider(),
): Readonly<Record<ReconciliationResult["status"], number>> {
  const tally = { matched: 0, variance: 0, unvalidated: 0 };
  for (const row of provider.reconciliation) tally[row.status] += 1;
  return tally;
}
