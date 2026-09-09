/**
 * CSV export shapes for the four primary tables.
 *
 * Design rules that are not negotiable here:
 *
 *  - MONEY IS NEVER A FLOAT. Every money column exports as the contract's
 *    minor-unit decimal string in an `*_minor` column, with the currency in its
 *    own column. A reader who wants dollars divides by 100 themselves; nothing
 *    in this product ever hands them a rounded decimal and calls it the amount.
 *  - LEDGER EVENTS EXPORT ONE ROW PER SETTLEMENT LINE, because the idempotency
 *    key is per line. Collapsing an event to one row would export a file that
 *    cannot be re-imported without inventing keys.
 *  - THERE IS NO TENANT-WIDE DUMP. Each builder takes rows that a repository
 *    already filtered by tenant and audience; nothing here re-reads storage and
 *    nothing here widens a scope.
 */
import {
  CHANNEL_LABEL,
  TIER_LABEL,
  transactionKeyString,
  type Edition,
  type LedgerEvent,
  type Money,
  type Opportunity,
  type Statement,
} from "@/contracts";
import type { CsvTable } from "./csv";

/** The four tables an operator may export. Anything else is not offered. */
export const EXPORTABLE_TABLES = ["opportunities", "editions", "ledger_events", "statements"] as const;
export type ExportableTable = (typeof EXPORTABLE_TABLES)[number];

export const EXPORT_TABLE_LABEL: Readonly<Record<ExportableTable, string>> = {
  opportunities: "Opportunities",
  editions: "Editions",
  ledger_events: "Ledger events (one row per settlement line)",
  statements: "Statements",
};

export const EXPORT_TABLE_NOTE: Readonly<Record<ExportableTable, string>> = {
  opportunities:
    "Every course × locale candidate you can see, with its stage and the assumption set it is costed against.",
  editions:
    "Committed editions with their production tier and distribution channel — one coupled decision, exported as two columns.",
  ledger_events:
    "One row per settlement line, carrying the full six-part transaction key. Amounts are the reported, authoritative values.",
  statements:
    "Party statements at header level, with the payout state and the count of transactions excluded for being unreconciled.",
};

const isTable = (v: string): v is ExportableTable =>
  (EXPORTABLE_TABLES as readonly string[]).includes(v);

/** Narrows a URL segment to a table this product actually exports. */
export const parseExportableTable = (v: string): ExportableTable | null => (isTable(v) ? v : null);

/* --------------------------------------------------------------- helpers */

const minor = (m: Money | undefined): string => (m === undefined ? "" : m.minor);
const currencyOf = (m: Money | undefined): string => (m === undefined ? "" : m.currency);

/* -------------------------------------------------------- opportunities */

export function opportunitiesCsv(rows: readonly Opportunity[]): CsvTable<Opportunity> {
  return {
    name: "opportunities",
    rows,
    columns: [
      { header: "opportunity_id", value: (r) => r.id },
      { header: "tenant_id", value: (r) => r.tenantId },
      { header: "title", value: (r) => r.title },
      { header: "course_id", value: (r) => r.courseId },
      { header: "locale", value: (r) => r.locale },
      { header: "stage", value: (r) => r.stage },
      // Which number ranks this row. Prospects rank by expected contribution,
      // committed editions by P50; there is no risk-adjusted P50 anywhere.
      { header: "ranking_key", value: (r) => rankingKeyFor(r.stage) },
      { header: "assumption_set_id", value: (r) => r.assumptionSetId },
      { header: "created_at", value: (r) => r.createdAt },
      { header: "committed_at", value: (r) => r.committedAt ?? "" },
      { header: "archived_reason", value: (r) => r.archivedReason ?? "" },
    ],
  };
}

/** The ranking key a stage uses. Exported so a spreadsheet cannot mix the two. */
export function rankingKeyFor(stage: Opportunity["stage"]): string {
  switch (stage) {
    case "prospect":
      return "contribution_expected";
    case "committed":
      return "contribution_p50";
    default:
      return "none";
  }
}

/* --------------------------------------------------------------- editions */

export function editionsCsv(rows: readonly Edition[]): CsvTable<Edition> {
  return {
    name: "editions",
    rows,
    columns: [
      { header: "edition_id", value: (r) => r.id },
      { header: "tenant_id", value: (r) => r.tenantId },
      { header: "opportunity_id", value: (r) => r.opportunityId },
      { header: "tier", value: (r) => r.tier },
      { header: "tier_label", value: (r) => TIER_LABEL[r.tier] },
      { header: "channel", value: (r) => r.channel },
      { header: "channel_label", value: (r) => CHANNEL_LABEL[r.channel] },
      { header: "source_version", value: (r) => r.sourceVersion },
      { header: "status", value: (r) => r.status },
      { header: "launched_on", value: (r) => r.launchedOn ?? "" },
    ],
  };
}

/* ---------------------------------------------------------- ledger events */

/** One exported row. An event with settlement lines produces one row per line. */
export interface LedgerEventCsvRow {
  readonly eventId: string;
  readonly tenantId: string;
  readonly editionId: string;
  readonly kind: LedgerEvent["kind"];
  readonly occurredAt: string;
  readonly importedAt: string;
  readonly reversesEventId: string;
  readonly lineIndex: number;
  readonly lineKind: string;
  readonly lineCode: string;
  readonly partyId: string;
  readonly amount: Money;
  readonly transactionKey: string;
}

/**
 * Flattens events to lines. The transaction key is taken positionally where an
 * event carries one key per line, and falls back to the event's first key when
 * a platform reported fewer keys than lines — never fabricated.
 */
export function ledgerEventRows(events: readonly LedgerEvent[]): readonly LedgerEventCsvRow[] {
  const out: LedgerEventCsvRow[] = [];
  for (const event of events) {
    const keyAt = (i: number): string => {
      const key = event.keys[i] ?? event.keys[0];
      return key === undefined ? "" : transactionKeyString(key);
    };
    const base = {
      eventId: event.id,
      tenantId: event.tenantId,
      editionId: event.editionId,
      kind: event.kind,
      occurredAt: event.occurredAt,
      importedAt: event.importedAt,
    };

    // Narrow on the SHAPE, not on the kind: the reversal variant's `kind` is
    // itself a union, so comparing it to one literal never removes the variant.
    if ("lines" in event) {
      const reverses = "reversesEventId" in event ? event.reversesEventId : "";
      event.lines.forEach((line, i) => {
        out.push({
          ...base,
          reversesEventId: reverses,
          lineIndex: i,
          lineKind: line.kind,
          lineCode: line.code,
          partyId: line.partyId ?? "",
          amount: line.amount,
          transactionKey: keyAt(i),
        });
      });
      continue;
    }

    // reserve_held / reserve_released / payout_marked / withholding_declared
    // carry a single amount rather than settlement lines.
    out.push({
      ...base,
      reversesEventId: "",
      lineIndex: 0,
      lineKind: "",
      lineCode: event.kind,
      partyId: "partyId" in event ? event.partyId : "",
      amount: event.amount,
      transactionKey: keyAt(0),
    });
  }
  return out;
}

export function ledgerEventsCsv(events: readonly LedgerEvent[]): CsvTable<LedgerEventCsvRow> {
  return {
    name: "ledger_events",
    rows: ledgerEventRows(events),
    columns: [
      { header: "event_id", value: (r) => r.eventId },
      { header: "tenant_id", value: (r) => r.tenantId },
      { header: "edition_id", value: (r) => r.editionId },
      { header: "kind", value: (r) => r.kind },
      { header: "occurred_at", value: (r) => r.occurredAt },
      { header: "imported_at", value: (r) => r.importedAt },
      { header: "reverses_event_id", value: (r) => r.reversesEventId },
      { header: "line_index", value: (r) => r.lineIndex },
      { header: "line_kind", value: (r) => r.lineKind },
      { header: "line_code", value: (r) => r.lineCode },
      { header: "party_id", value: (r) => r.partyId },
      { header: "currency", value: (r) => currencyOf(r.amount) },
      { header: "amount_minor", value: (r) => minor(r.amount) },
      { header: "transaction_key", value: (r) => r.transactionKey },
    ],
  };
}

/* ------------------------------------------------------------- statements */

export function statementsCsv(rows: readonly Statement[]): CsvTable<Statement> {
  return {
    name: "statements",
    rows,
    columns: [
      { header: "statement_id", value: (r) => r.id },
      { header: "tenant_id", value: (r) => r.tenantId },
      { header: "party_id", value: (r) => r.partyId },
      { header: "party_name", value: (r) => r.partyName },
      { header: "period_from", value: (r) => r.periodFrom },
      { header: "period_to", value: (r) => r.periodTo },
      { header: "currency", value: (r) => currencyOf(r.netPayable) },
      { header: "gross_earned_minor", value: (r) => minor(r.grossEarned) },
      { header: "refunds_reversed_minor", value: (r) => minor(r.refundsReversed) },
      { header: "withholding_declared_minor", value: (r) => minor(r.withholdingDeclared) },
      { header: "net_payable_minor", value: (r) => minor(r.netPayable) },
      { header: "payout_state", value: (r) => r.payoutState },
      { header: "excluded_unreconciled_count", value: (r) => r.excludedUnreconciledCount },
      { header: "line_count", value: (r) => r.lines.length },
    ],
  };
}
