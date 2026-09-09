/**
 * The importer, as a pure function.
 *
 * Three rules this module exists to hold:
 *
 *  1. IMPORTED AMOUNTS ARE AUTHORITATIVE. Nothing here recomputes a reported
 *     figure. The quote is attached alongside as a reconciliation result.
 *  2. IDEMPOTENCY IS ON THE FULL SIX-PART KEY. `planImport` carries a live set
 *     of key strings, so a duplicate inside the same file and a duplicate
 *     against the existing ledger are the same thing. Re-importing a file
 *     inserts zero rows.
 *  3. A MISSING RULE NEVER BLOCKS AN IMPORT. Every classification path returns
 *     a `ReconciliationResult`; none of them can reject a row. The only rows
 *     that fail to become events are rows that are not `ImportRow`s at all, and
 *     those fail in the parser, before ingestion.
 *
 * Being a pure function over (rows, existing keys) is what lets the import
 * surface show a truthful preview BEFORE writing, and lets the idempotency
 * replay be a real second pass rather than a caption.
 */
import type {
  ImportSummary, JournalEntry, LedgerEvent, LedgerEventId, ReconciliationResult,
  TenantId, ISOInstant, SettlementLine,
} from "@/contracts";
import { asId, isoInstant, money, negateMoney, transactionKeyString } from "@/contracts";
import { zImportRow, type ImportRow } from "@/contracts/schemas";
import { eventIdFor, eventIdForRow, keySetOf, saleLookupKey, transactionKeyOf } from "./keys";
import { journalFor } from "./journal-model";
import { reconcileImportedRow, reportedOperatorLine } from "./settlement";

/* ------------------------------------------------------------- parsing */

export interface ParseFailure {
  readonly index: number;
  readonly message: string;
}

export interface ParseResult {
  readonly rows: readonly ImportRow[];
  readonly failures: readonly ParseFailure[];
  /** Set when the text is not a JSON array or newline-delimited JSON at all. */
  readonly fatal?: string;
}

/**
 * Parse pasted report text. Accepts a JSON array of rows or newline-delimited
 * JSON objects. EVERY row goes through `zImportRow` — types vanish at runtime
 * and this is the boundary.
 */
export function parseImportText(text: string): ParseResult {
  const trimmed = text.trim();
  if (trimmed === "") return { rows: [], failures: [], fatal: "Nothing to parse." };

  let candidates: unknown[];
  if (trimmed.startsWith("[")) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (!Array.isArray(parsed)) return { rows: [], failures: [], fatal: "Expected a JSON array of rows." };
      candidates = parsed;
    } catch (error) {
      return { rows: [], failures: [], fatal: `Not valid JSON: ${asMessage(error)}` };
    }
  } else {
    candidates = [];
    const lines = trimmed.split("\n").map((l) => l.trim()).filter((l) => l !== "");
    for (const line of lines) {
      try {
        candidates.push(JSON.parse(line) as unknown);
      } catch (error) {
        return {
          rows: [],
          failures: [],
          fatal: `Expected a JSON array or one JSON object per line: ${asMessage(error)}`,
        };
      }
    }
  }

  const rows: ImportRow[] = [];
  const failures: ParseFailure[] = [];
  candidates.forEach((candidate, index) => {
    const result = zImportRow.safeParse(candidate);
    if (result.success) rows.push(result.data);
    else {
      failures.push({
        index,
        message: result.error.issues
          .map((i) => `${i.path.join(".") || "(row)"}: ${i.message}`)
          .join("; "),
      });
    }
  });
  return { rows, failures };
}

const asMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/* ------------------------------------------------------------- planning */

export interface PlannedRow {
  readonly row: ImportRow;
  readonly keyString: string;
  readonly duplicate: boolean;
  /** Present only when the row is new. */
  readonly event?: LedgerEvent;
  readonly journal?: JournalEntry;
  readonly reconciliation?: ReconciliationResult;
}

export interface ImportPlan {
  readonly summary: ImportSummary;
  readonly rows: readonly PlannedRow[];
  /** The NEW events: what this file adds to the ledger. */
  readonly events: readonly LedgerEvent[];
  /**
   * Every row of the file as an event, duplicates included. This is what is
   * handed to the repository, so idempotency is enforced where it belongs — on
   * the stored six-part keys — and the repository's own summary can report
   * `inserted: 0, duplicates: N` rather than being handed a pre-filtered list.
   */
  readonly submission: readonly LedgerEvent[];
  readonly journals: readonly JournalEntry[];
  readonly reconciliation: readonly ReconciliationResult[];
  /** Rows whose reversal target was not found. Recorded, never rejected. */
  readonly unresolvedReversals: number;
}

export interface PlanOptions {
  readonly tenantId: TenantId;
  readonly importedAt: ISOInstant;
  /** What the ledger already holds. Membership by six-part key means duplicate. */
  readonly existingEvents?: readonly LedgerEvent[];
}

const EMPTY_SUMMARY: ImportSummary = {
  received: 0, inserted: 0, duplicates: 0, matched: 0, variance: 0, unvalidated: 0,
};

/**
 * Turn reported rows into events, journals and reconciliation results.
 *
 * Pure: the same inputs give the same plan, which is what makes the two-pass
 * idempotency replay on the import surface a real demonstration.
 */
export function planImport(
  rows: readonly ImportRow[],
  options: PlanOptions,
): ImportPlan {
  const existing = options.existingEvents ?? [];
  const seenKeys = keySetOf(existing);

  const salesByLookup = new Map<string, LedgerEvent>();
  for (const event of existing) {
    if (event.kind !== "sale_reported") continue;
    for (const key of event.keys) {
      salesByLookup.set(saleLookupKey(key.platformAccount, key.transactionId), event);
    }
  }

  const planned: PlannedRow[] = [];
  const events: LedgerEvent[] = [];
  const submission: LedgerEvent[] = [];
  const journals: JournalEntry[] = [];
  const reconciliation: ReconciliationResult[] = [];
  let inserted = 0;
  let duplicates = 0;
  let matched = 0;
  let variance = 0;
  let unvalidated = 0;
  let unresolvedReversals = 0;

  for (const row of rows) {
    const keyString = transactionKeyString(transactionKeyOf(row));
    const reversedSale =
      row.reversesTransactionId === undefined
        ? undefined
        : salesByLookup.get(saleLookupKey(row.platformAccount, row.reversesTransactionId));

    const event = buildEvent(row, options, reversedSale);
    submission.push(event);

    if (seenKeys.has(keyString)) {
      duplicates += 1;
      planned.push({ row, keyString, duplicate: true });
      continue;
    }
    seenKeys.add(keyString);

    const result = reconcileImportedRow({
      row,
      eventId: event.id,
      importedAt: options.importedAt,
      reversedSale,
    });
    const journal = journalFor(event);

    if ((row.eventType === "refund" || row.eventType === "chargeback") && reversedSale === undefined) {
      unresolvedReversals += 1;
    }
    if (event.kind === "sale_reported") {
      for (const key of event.keys) {
        salesByLookup.set(saleLookupKey(key.platformAccount, key.transactionId), event);
      }
    }

    events.push(event);
    reconciliation.push(result);
    if (journal !== null) journals.push(journal);
    planned.push({
      row,
      keyString,
      duplicate: false,
      event,
      reconciliation: result,
      ...(journal === null ? {} : { journal }),
    });

    inserted += 1;
    if (result.status === "matched") matched += 1;
    else if (result.status === "variance") variance += 1;
    else unvalidated += 1;
  }

  return {
    summary: { ...EMPTY_SUMMARY, received: rows.length, inserted, duplicates, matched, variance, unvalidated },
    rows: planned,
    events,
    submission,
    journals,
    reconciliation,
    unresolvedReversals,
  };
}

/**
 * One reported row -> one ledger event.
 *
 * The reported gross and the reported operator receipt are stored EXACTLY as
 * reported. A reversal takes the STORED original lines, negated — never a fresh
 * computation under current rules.
 */
function buildEvent(
  row: ImportRow,
  options: PlanOptions,
  reversedSale: LedgerEvent | undefined,
): LedgerEvent {
  const id: LedgerEventId = eventIdForRow(row);
  const base = {
    id,
    tenantId: options.tenantId,
    editionId: asId<"Edition">(row.editionId),
    occurredAt: isoInstant(row.occurredAt),
    importedAt: options.importedAt,
    keys: [transactionKeyOf(row)],
  };

  switch (row.eventType) {
    case "sale":
      return {
        ...base,
        kind: "sale_reported",
        gross: money(BigInt(row.grossMinor), row.currency),
        lines: [reportedOperatorLine(row)],
      };
    case "refund":
    case "chargeback": {
      const lines: readonly SettlementLine[] =
        reversedSale !== undefined && reversedSale.kind === "sale_reported"
          ? reversedSale.lines.map((line) => ({ ...line, amount: negateMoney(line.amount) }))
          : [reportedOperatorLine(row)];
      const reversesEventId =
        reversedSale?.id ??
        eventIdFor(row.platformAccount, row.reversesTransactionId ?? row.transactionId, row.transactionVersion);
      return {
        ...base,
        kind: row.eventType === "refund" ? "refund_reported" : "chargeback_reported",
        reversesEventId,
        lines,
      };
    }
    case "reserve_hold":
    case "reserve_release":
      return {
        ...base,
        kind: row.eventType === "reserve_hold" ? "reserve_held" : "reserve_released",
        amount: money(BigInt(row.operatorReceiptMinor), row.currency),
      };
  }
}

/* ------------------------------------------------- idempotency replay */

export interface ReplayPass {
  readonly pass: 1 | 2;
  readonly summary: ImportSummary;
}

/**
 * Import the same file twice against an empty ledger.
 *
 * Pass 2 must report `inserted: 0, duplicates: received`. This is the single
 * most convincing thing the import surface can show, so it is computed by the
 * same `planImport` the real import uses, not asserted in prose.
 */
export function replayTwice(
  rows: readonly ImportRow[],
  options: PlanOptions,
): readonly [ReplayPass, ReplayPass] {
  const first = planImport(rows, { ...options, existingEvents: [] });
  const second = planImport(rows, { ...options, existingEvents: first.events });
  return [
    { pass: 1, summary: first.summary },
    { pass: 2, summary: second.summary },
  ];
}
