/**
 * Reconciliation view models.
 *
 * `unvalidated` IS NOT AN ERROR. It is the contractually correct outcome when
 * no platform rule covers a row's dimensions, and the corpus deliberately ships
 * rows that hit it. Everything here treats it as a neutral, expected third
 * state — it gets its own count, its own tone and its own sentence ("accepted,
 * not checked"), never a red badge and never a bucket called "failed".
 *
 * Variance is attributed to LINES, not to one summary number: the reported
 * figures the platform actually stated are placed beside the quoted lines, and
 * the lines the report does not state are labelled as unreported rather than
 * silently treated as zero.
 */
import type {
  LedgerEvent, Money, ReconciliationResult, ReconciliationStatus, SettlementLine,
} from "@/contracts";
import { RECONCILIATION_REASONS, money, sumMoney, toMinor } from "@/contracts";
import type { QuotedSale } from "./settlement";
import { OPERATOR_PARTY_ID, operatorShareOf } from "./settlement";

export const RECONCILIATION_STATUSES: readonly ReconciliationStatus[] = [
  "matched",
  "variance",
  "unvalidated",
];

/** Tone words, not colours. `unvalidated` is neutral on purpose. */
export const STATUS_TONE: Readonly<Record<ReconciliationStatus, "good" | "warn" | "neutral">> = {
  matched: "good",
  variance: "warn",
  unvalidated: "neutral",
};

export const STATUS_LABEL: Readonly<Record<ReconciliationStatus, string>> = {
  matched: "Matched",
  variance: "Variance",
  unvalidated: "Accepted, not checked",
};

export const STATUS_MEANING: Readonly<Record<ReconciliationStatus, string>> = {
  matched: "The quote agrees with the reported amount to the minor unit.",
  variance:
    "The quote disagrees with the reported amount. The reported amount stands: it is " +
    "authoritative and the quote is the opinion.",
  unvalidated:
    "We accepted this and could not check it. No settlement rule covers these dimensions, " +
    "so there is nothing to compare the reported amount against. This is an expected " +
    "outcome, not a failure, and it never blocked the import.",
};

/** Reason text comes from the shared registry. Never invent a reason string. */
export function reasonText(code: string): string {
  const table = RECONCILIATION_REASONS as Readonly<Record<string, string | undefined>>;
  return table[code] ?? code;
}

/* ---------------------------------------------------------------- ageing */

export interface AgeingBucket {
  readonly label: string;
  readonly minDays: number;
  readonly maxDays: number | null;
  readonly count: number;
}

const BUCKETS: readonly { label: string; min: number; max: number | null }[] = [
  { label: "0–30 days", min: 0, max: 30 },
  { label: "31–60 days", min: 31, max: 60 },
  { label: "61–90 days", min: 61, max: 90 },
  { label: "Over 90 days", min: 91, max: null },
];

export function ageingOf(results: readonly ReconciliationResult[]): readonly AgeingBucket[] {
  return BUCKETS.map((bucket) => ({
    label: bucket.label,
    minDays: bucket.min,
    maxDays: bucket.max,
    count: results.filter(
      (r) => r.ageDays >= bucket.min && (bucket.max === null || r.ageDays <= bucket.max),
    ).length,
  }));
}

/* -------------------------------------------------------------- grouping */

export interface StatusGroup {
  readonly status: ReconciliationStatus;
  readonly count: number;
  readonly share: string;
  /** Signed variance total for this status, per currency. Never summed across. */
  readonly varianceByCurrency: readonly { readonly currency: string; readonly amount: Money }[];
  readonly reasons: readonly { readonly code: string; readonly count: number; readonly text: string }[];
  readonly ageing: readonly AgeingBucket[];
}

export interface ReconciliationSummary {
  readonly total: number;
  readonly groups: readonly StatusGroup[];
  readonly ageing: readonly AgeingBucket[];
  readonly oldestUnreconciledDays: number;
}

function varianceByCurrency(
  results: readonly ReconciliationResult[],
): readonly { readonly currency: string; readonly amount: Money }[] {
  const totals = new Map<string, bigint>();
  for (const r of results) {
    if (r.variance === undefined) continue;
    const currency = r.variance.currency;
    totals.set(currency, (totals.get(currency) ?? 0n) + toMinor(r.variance));
  }
  return [...totals.entries()]
    .map(([currency, minor]) => ({ currency, amount: money(minor, currency) }))
    .sort((a, b) => a.currency.localeCompare(b.currency));
}

function percent(part: number, whole: number): string {
  if (whole === 0) return "0.0%";
  return `${((part / whole) * 100).toFixed(1)}%`;
}

export function summariseReconciliation(
  results: readonly ReconciliationResult[],
): ReconciliationSummary {
  const groups = RECONCILIATION_STATUSES.map((status) => {
    const inGroup = results.filter((r) => r.status === status);
    const reasonCounts = new Map<string, number>();
    for (const r of inGroup) reasonCounts.set(r.reasonCode, (reasonCounts.get(r.reasonCode) ?? 0) + 1);
    return {
      status,
      count: inGroup.length,
      share: percent(inGroup.length, results.length),
      varianceByCurrency: varianceByCurrency(inGroup),
      reasons: [...reasonCounts.entries()]
        .map(([code, count]) => ({ code, count, text: reasonText(code) }))
        .sort((a, b) => b.count - a.count || a.code.localeCompare(b.code)),
      ageing: ageingOf(inGroup),
    };
  });

  const notMatched = results.filter((r) => r.status !== "matched");
  return {
    total: results.length,
    groups,
    ageing: ageingOf(results),
    oldestUnreconciledDays: notMatched.reduce((max, r) => Math.max(max, r.ageDays), 0),
  };
}

/* --------------------------------------------------- variance attribution */

export interface AttributionLine {
  readonly key: string;
  readonly label: string;
  readonly kind: SettlementLine["kind"] | "gross";
  readonly partyId?: string;
  readonly quoted?: Money;
  readonly reported?: Money;
  readonly difference?: Money;
  /** True when the platform report simply does not state this line. */
  readonly unreported: boolean;
}

const KIND_LABEL: Readonly<Record<SettlementLine["kind"] | "gross", string>> = {
  gross: "Gross",
  platform_fee: "Platform fee",
  affiliate: "Affiliate commission (on the NET)",
  co_producer: "Co-producer share (on the post-affiliate remainder)",
  producer: "Producer residual",
  tax: "Tax",
};

/**
 * Line-level attribution of a variance.
 *
 * The report states a gross and the operator's receipt; the quote states five
 * lines. Rows the report does not state are marked `unreported` — they are NOT
 * treated as zero and NOT diffed, because "not stated" and "stated as nothing"
 * are different facts.
 */
export function attributeVariance(
  event: LedgerEvent,
  quoted: QuotedSale | null,
): readonly AttributionLine[] {
  if (event.kind !== "sale_reported") return [];
  const currency = event.gross.currency;
  const out: AttributionLine[] = [];

  const quotedGross = quoted?.quote.gross;
  out.push({
    key: "gross",
    label: KIND_LABEL.gross,
    kind: "gross",
    reported: event.gross,
    ...(quotedGross === undefined ? {} : { quoted: quotedGross }),
    ...(quotedGross === undefined
      ? {}
      : { difference: money(toMinor(event.gross) - toMinor(quotedGross), currency) }),
    unreported: false,
  });

  const reportedShare = operatorShareOf(event.lines, currency);
  const quotedLines = quoted?.quote.lines ?? [];

  quotedLines.forEach((line, index) => {
    const isOperatorShare = line.kind === "co_producer" && line.partyId === OPERATOR_PARTY_ID;
    if (isOperatorShare) {
      out.push({
        key: `${line.code}-${index}`,
        label: `${KIND_LABEL[line.kind]} — ${OPERATOR_PARTY_ID}`,
        kind: line.kind,
        partyId: line.partyId,
        quoted: line.amount,
        reported: reportedShare,
        difference: money(toMinor(reportedShare) - toMinor(line.amount), currency),
        unreported: false,
      });
      return;
    }
    out.push({
      key: `${line.code}-${index}`,
      label: `${KIND_LABEL[line.kind]} — ${line.code}`,
      kind: line.kind,
      ...(line.partyId === undefined ? {} : { partyId: line.partyId }),
      quoted: line.amount,
      unreported: true,
    });
  });

  if (quoted === null) {
    out.push({
      key: "reported-operator-share",
      label: `${KIND_LABEL.co_producer} — ${OPERATOR_PARTY_ID}`,
      kind: "co_producer",
      partyId: OPERATOR_PARTY_ID,
      reported: reportedShare,
      unreported: false,
    });
  }

  return out;
}

/** The waterfall the inspector draws, straight off the quote. Never recomputed. */
export interface WaterfallAmounts {
  readonly gross: Money;
  readonly platformFees: Money;
  readonly affiliate: Money;
  readonly coProducers: Money;
  readonly producerResidual: Money;
}

export function waterfallOf(quote: QuotedSale): WaterfallAmounts {
  const currency = quote.quote.gross.currency;
  const of = (kind: SettlementLine["kind"]): Money =>
    sumMoney(
      quote.quote.lines.filter((l) => l.kind === kind).map((l) => l.amount),
      currency,
    );
  return {
    gross: quote.quote.gross,
    platformFees: of("platform_fee"),
    affiliate: of("affiliate"),
    coProducers: of("co_producer"),
    producerResidual: of("producer"),
  };
}
