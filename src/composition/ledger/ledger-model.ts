/**
 * Ledger event view models.
 *
 * Pages stay thin: they receive rows that already know their label, their
 * signed amount, their six-part keys and their reconciliation status. No page
 * computes a settlement, and no page re-derives an amount from lines.
 */
import type {
  EditionId, LedgerEvent, LedgerEventId, Money, ReconciliationResult,
  ReconciliationStatus, TransactionKey,
} from "@/contracts";
import { money, sumMoney, toMinor, transactionKeyString } from "@/contracts";

export type LedgerKind = LedgerEvent["kind"];

export const LEDGER_KINDS: readonly LedgerKind[] = [
  "sale_reported",
  "refund_reported",
  "chargeback_reported",
  "reserve_held",
  "reserve_released",
  "payout_marked",
  "withholding_declared",
];

export const KIND_LABEL: Readonly<Record<LedgerKind, string>> = {
  sale_reported: "Sale",
  refund_reported: "Refund",
  chargeback_reported: "Chargeback",
  reserve_held: "Reserve held",
  reserve_released: "Reserve released",
  payout_marked: "Payout marked",
  withholding_declared: "Withholding declared",
};

/** What the row means in one line, so the ledger reads without a legend. */
export const KIND_MEANING: Readonly<Record<LedgerKind, string>> = {
  sale_reported: "Reported sale. The operator's co-producer share is what enters our books.",
  refund_reported: "Reverses the stored original lines exactly. Never recomputed.",
  chargeback_reported: "Reverses the stored original lines, plus any dispute fee.",
  reserve_held: "Available cash reclassified as restricted. Not an expense.",
  reserve_released: "Restricted cash returned to available. Not income.",
  payout_marked: "Record-keeping state only. Crosscourse never transmits funds.",
  withholding_declared: "Operator-declared. Crosscourse makes no tax determination.",
};

export interface LedgerRowView {
  readonly id: LedgerEventId;
  readonly kind: LedgerKind;
  readonly kindLabel: string;
  readonly editionId: EditionId;
  readonly editionLabel: string;
  readonly occurredAt: string;
  readonly importedAt: string;
  /** Signed, in the reported currency. Sales and reversals show the operator's share. */
  readonly amount: Money;
  readonly gross?: Money;
  readonly keys: readonly TransactionKey[];
  readonly keyStrings: readonly string[];
  readonly parties: readonly string[];
  readonly status?: ReconciliationStatus;
  readonly reasonCode?: string;
  readonly variance?: Money;
}

/** The signed amount that enters the operator's books for this event. */
export function bookedAmountOf(event: LedgerEvent): Money {
  switch (event.kind) {
    case "sale_reported":
    case "refund_reported":
    case "chargeback_reported": {
      const currency = event.kind === "sale_reported"
        ? event.gross.currency
        : event.lines[0]?.amount.currency ?? "USD";
      const mine = event.lines.filter((l) => l.kind === "co_producer");
      if (mine.length === 0) return money(0n, currency);
      return sumMoney(mine.map((l) => l.amount), currency);
    }
    default:
      return event.amount;
  }
}

function partiesOf(event: LedgerEvent): readonly string[] {
  const ids = new Set<string>();
  if (event.kind === "payout_marked" || event.kind === "withholding_declared") ids.add(event.partyId);
  if (event.kind === "sale_reported" || event.kind === "refund_reported" || event.kind === "chargeback_reported") {
    for (const line of event.lines) if (line.partyId !== undefined) ids.add(line.partyId);
  }
  return [...ids];
}

export interface LedgerViewOptions {
  readonly editionLabels?: ReadonlyMap<string, string>;
  readonly reconciliation?: readonly ReconciliationResult[];
}

export function toLedgerRows(
  events: readonly LedgerEvent[],
  options: LedgerViewOptions = {},
): readonly LedgerRowView[] {
  const byEvent = new Map<string, ReconciliationResult>();
  for (const r of options.reconciliation ?? []) byEvent.set(r.eventId, r);

  return events.map((event) => {
    const result = byEvent.get(event.id);
    return {
      id: event.id,
      kind: event.kind,
      kindLabel: KIND_LABEL[event.kind],
      editionId: event.editionId,
      editionLabel: options.editionLabels?.get(event.editionId) ?? event.editionId,
      occurredAt: event.occurredAt,
      importedAt: event.importedAt,
      amount: bookedAmountOf(event),
      ...(event.kind === "sale_reported" ? { gross: event.gross } : {}),
      keys: event.keys,
      keyStrings: event.keys.map(transactionKeyString),
      parties: partiesOf(event),
      ...(result === undefined
        ? {}
        : {
            status: result.status,
            reasonCode: result.reasonCode,
            ...(result.variance === undefined ? {} : { variance: result.variance }),
          }),
    };
  });
}

export interface LedgerFilter {
  readonly editionId?: string;
  readonly kind?: LedgerKind;
  readonly status?: ReconciliationStatus;
}

export function applyLedgerFilter(
  rows: readonly LedgerRowView[],
  filter: LedgerFilter,
): readonly LedgerRowView[] {
  return rows.filter((row) => {
    if (filter.editionId !== undefined && row.editionId !== filter.editionId) return false;
    if (filter.kind !== undefined && row.kind !== filter.kind) return false;
    if (filter.status !== undefined && row.status !== filter.status) return false;
    return true;
  });
}

export interface KindTally {
  readonly kind: LedgerKind;
  readonly label: string;
  readonly count: number;
}

export function tallyKinds(rows: readonly LedgerRowView[]): readonly KindTally[] {
  return LEDGER_KINDS.map((kind) => ({
    kind,
    label: KIND_LABEL[kind],
    count: rows.filter((r) => r.kind === kind).length,
  })).filter((t) => t.count > 0);
}

/**
 * Booked totals, PER CURRENCY. Reserve movements are reported separately from
 * trading amounts because a reserve is a reclassification, not a cost or a gain.
 */
export interface LedgerTotals {
  readonly currency: string;
  readonly sales: Money;
  readonly reversals: Money;
  readonly netTrading: Money;
  readonly reserveHeld: Money;
  readonly reserveReleased: Money;
  readonly restrictedOutstanding: Money;
}

export function totalsByCurrency(rows: readonly LedgerRowView[]): readonly LedgerTotals[] {
  const currencies = [...new Set(rows.map((r) => r.amount.currency))].sort();
  return currencies.map((currency) => {
    const inCurrency = rows.filter((r) => r.amount.currency === currency);
    const sum = (predicate: (row: LedgerRowView) => boolean): Money => {
      const values = inCurrency.filter(predicate).map((r) => r.amount);
      return values.length === 0 ? money(0n, currency) : sumMoney(values, currency);
    };
    const abs = (m: Money): Money => money(toMinor(m) < 0n ? -toMinor(m) : toMinor(m), currency);
    const sales = sum((r) => r.kind === "sale_reported");
    const reversals = sum((r) => r.kind === "refund_reported" || r.kind === "chargeback_reported");
    const held = abs(sum((r) => r.kind === "reserve_held"));
    const released = abs(sum((r) => r.kind === "reserve_released"));
    return {
      currency,
      sales,
      reversals,
      netTrading: money(toMinor(sales) + toMinor(reversals), currency),
      reserveHeld: held,
      reserveReleased: released,
      restrictedOutstanding: money(toMinor(held) - toMinor(released), currency),
    };
  });
}
