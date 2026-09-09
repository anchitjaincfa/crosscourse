/**
 * Double-entry postings for an imported event, and the balance invariant.
 *
 * THE OPERATOR'S OWN BOOKS ONLY. The platform pays the affiliate and the
 * producer directly, so those are not our expenses — they are the explanation
 * of how the operator's receipt arose, and they live in the settlement quote,
 * not in this journal. That is exactly what `CANONICAL_SALE_JOURNAL` pins:
 * receivable +3208 / revenue -3208, and nothing else.
 *
 * A REFUND REVERSES THE STORED LINES. `postingsFor` reads the event's own
 * stored lines and negates them. It never re-quotes and never consults a rule.
 *
 * A RESERVE RECLASSIFIES CASH. `restricted_cash` against `cash`, never an
 * expense account, never a change in contribution. The direction comes from the
 * reported event type and the magnitude from the reported amount.
 *
 * Journals balance PER JOURNAL AND PER CURRENCY. `imbalancesOf` (src/server,
 * shared with the database trigger) is the single implementation of that check;
 * this module never re-adds the postings its own way.
 */
import type { JournalEntry, JournalPosting, LedgerEvent, Money } from "@/contracts";
import { asId, money, negateMoney, toMinor } from "@/contracts";
import { imbalancesOf, type Imbalance } from "@/server/repositories/core/journal-balance";
import { operatorShareOf } from "./settlement";

const currencyOf = (event: LedgerEvent): string => {
  switch (event.kind) {
    case "sale_reported":
      return event.gross.currency;
    case "refund_reported":
    case "chargeback_reported":
      return event.lines[0]?.amount.currency ?? "USD";
    default:
      return event.amount.currency;
  }
};

const magnitude = (m: Money): bigint => {
  const v = toMinor(m);
  return v < 0n ? -v : v;
};

/** The postings one ledger event produces in the operator's books. */
export function postingsFor(event: LedgerEvent): readonly JournalPosting[] {
  const currency = currencyOf(event);

  switch (event.kind) {
    case "sale_reported": {
      const share = operatorShareOf(event.lines, currency);
      if (toMinor(share) === 0n) return [];
      return [
        { account: "receivable", amount: share, memo: "Reported operator co-producer share" },
        { account: "revenue", amount: negateMoney(share) },
      ];
    }
    case "refund_reported":
    case "chargeback_reported": {
      // The stored reversal lines, already the negation of the original sale.
      const share = operatorShareOf(event.lines, currency);
      const postings: JournalPosting[] = [];
      if (toMinor(share) !== 0n) {
        postings.push({
          account: "revenue",
          amount: negateMoney(share),
          memo: "Reverses the stored original lines",
        });
        postings.push({ account: "receivable", amount: share });
      }
      const fee = event.disputeFee;
      if (fee !== undefined && toMinor(fee) !== 0n) {
        const abs = money(magnitude(fee), fee.currency);
        postings.push({ account: "dispute_fee_expense", amount: abs });
        postings.push({ account: "cash", amount: negateMoney(abs) });
      }
      return postings;
    }
    case "reserve_held":
    case "reserve_released": {
      // Direction from the reported event type, magnitude from the reported
      // amount. A reserve is NEVER an expense.
      const abs = magnitude(event.amount);
      if (abs === 0n) return [];
      const movement = event.kind === "reserve_held" ? abs : -abs;
      return [
        {
          account: "restricted_cash",
          amount: money(movement, currency),
          memo: event.kind === "reserve_held" ? "Chargeback reserve held" : "Reserve released",
        },
        { account: "cash", amount: money(-movement, currency) },
      ];
    }
    case "payout_marked": {
      const abs = money(magnitude(event.amount), currency);
      if (toMinor(abs) === 0n) return [];
      return [
        { account: "rights_holder_payable", amount: abs, partyId: event.partyId },
        { account: "cash", amount: negateMoney(abs) },
      ];
    }
    case "withholding_declared": {
      const abs = money(magnitude(event.amount), currency);
      if (toMinor(abs) === 0n) return [];
      return [
        { account: "rights_holder_payable", amount: abs, partyId: event.partyId },
        { account: "withholding_payable", amount: negateMoney(abs), partyId: event.partyId },
      ];
    }
  }
  return [];
}

const NARRATIVE: Readonly<Record<LedgerEvent["kind"], string>> = {
  sale_reported: "Reported sale — operator co-producer share",
  refund_reported: "Reported refund — reverses the stored sale lines",
  chargeback_reported: "Reported chargeback — reverses the stored sale lines",
  reserve_held: "Reserve held — available cash reclassified as restricted",
  reserve_released: "Reserve released — restricted cash returned to available",
  payout_marked: "Payout marked — record-keeping only, no funds are transmitted",
  withholding_declared: "Withholding declared by the operator",
};

export function journalFor(event: LedgerEvent): JournalEntry | null {
  const postings = postingsFor(event);
  if (postings.length === 0) return null;
  return {
    id: asId<"Journal">(`jrn_${event.id}`),
    tenantId: event.tenantId,
    editionId: event.editionId,
    sourceEventId: event.id,
    occurredAt: event.occurredAt,
    narrative: NARRATIVE[event.kind],
    postings,
  };
}

/* ------------------------------------------------------------ view models */

export interface JournalView {
  readonly entry: JournalEntry;
  readonly kind: LedgerEvent["kind"] | "unknown";
  /** Signed total per currency. Empty when the journal balances. */
  readonly imbalances: readonly Imbalance[];
  readonly balanced: boolean;
  /** Sum of the debits, per currency, for display. */
  readonly debitsByCurrency: readonly { readonly currency: string; readonly amount: Money }[];
  readonly creditsByCurrency: readonly { readonly currency: string; readonly amount: Money }[];
}

function sideTotals(
  postings: readonly JournalPosting[],
  side: "debit" | "credit",
): readonly { readonly currency: string; readonly amount: Money }[] {
  const totals = new Map<string, bigint>();
  for (const posting of postings) {
    const v = toMinor(posting.amount);
    if (side === "debit" && v <= 0n) continue;
    if (side === "credit" && v >= 0n) continue;
    const abs = v < 0n ? -v : v;
    totals.set(posting.amount.currency, (totals.get(posting.amount.currency) ?? 0n) + abs);
  }
  return [...totals.entries()]
    .map(([currency, minor]) => ({ currency, amount: money(minor, currency) }))
    .sort((a, b) => a.currency.localeCompare(b.currency));
}

export function journalView(
  entry: JournalEntry,
  kind: LedgerEvent["kind"] | "unknown" = "unknown",
): JournalView {
  const imbalances = imbalancesOf(entry.postings);
  return {
    entry,
    kind,
    imbalances,
    balanced: imbalances.length === 0,
    debitsByCurrency: sideTotals(entry.postings, "debit"),
    creditsByCurrency: sideTotals(entry.postings, "credit"),
  };
}

export interface JournalSummary {
  readonly journals: number;
  readonly balanced: number;
  readonly unbalanced: number;
  readonly currencies: readonly string[];
  /** Debits and credits per currency across every journal shown. */
  readonly totals: readonly {
    readonly currency: string;
    readonly debits: Money;
    readonly credits: Money;
    readonly balanced: boolean;
  }[];
}

/** Totals are PARTITIONED BY CURRENCY. Summing across currencies is meaningless. */
export function summariseJournals(views: readonly JournalView[]): JournalSummary {
  const debits = new Map<string, bigint>();
  const credits = new Map<string, bigint>();
  for (const view of views) {
    for (const posting of view.entry.postings) {
      const v = toMinor(posting.amount);
      const currency = posting.amount.currency;
      if (v > 0n) debits.set(currency, (debits.get(currency) ?? 0n) + v);
      else if (v < 0n) credits.set(currency, (credits.get(currency) ?? 0n) - v);
    }
  }
  const currencies = [...new Set([...debits.keys(), ...credits.keys()])].sort();
  return {
    journals: views.length,
    balanced: views.filter((v) => v.balanced).length,
    unbalanced: views.filter((v) => !v.balanced).length,
    currencies,
    totals: currencies.map((currency) => {
      const d = debits.get(currency) ?? 0n;
      const c = credits.get(currency) ?? 0n;
      return {
        currency,
        debits: money(d, currency),
        credits: money(c, currency),
        balanced: d === c,
      };
    }),
  };
}
