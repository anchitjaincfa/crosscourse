/**
 * The quoting and validation seam for the ledger surfaces.
 *
 * WHAT IS AUTHORITATIVE AND WHAT IS AN OPINION.
 * Everything an `ImportRow` states — the gross, the operator receipt — is
 * authoritative and is stored exactly as reported. The quote produced here is
 * an OPINION about the same sale, computed by `@/engine/rules`. It validates
 * the report; it never replaces it, and a missing rule can only ever produce
 * `unvalidated`.
 *
 * WHAT THE REPORT ACTUALLY CONTAINS. `zImportRow` carries a gross and the
 * operator's receipt. It does NOT carry a fee/affiliate/producer breakdown, so
 * the stored event has exactly one reported settlement line: the operator's
 * co-producer share. Inventing the other four lines from our own rule rows and
 * then "reconciling" against them would be a tautology, so reconciliation
 * compares the two amounts the report and the quote BOTH state:
 *
 *     reported operator receipt   vs   quoted co-producer share
 *
 * The full five-line quote is still shown, in the settlement inspector, which
 * is what makes a variance legible as a difference between two specific lines
 * rather than one summary number.
 *
 * REFUNDS ARE NOT RE-QUOTED. A refund is validated against the STORED original
 * lines, negated. Current rules never enter into it.
 */
import type {
  ISOInstant, LedgerEvent, LedgerEventId, Money, Platform,
  ReconciliationResult, SaleFacts, SettlementLine, SettlementQuote, SettlementRule,
} from "@/contracts";
import { isoInstant, money, negateMoney, sumMoney, toMinor } from "@/contracts";
import type { ImportRow } from "@/contracts/schemas";
import {
  CO_PRODUCER_LINE_CODE,
  DEFAULT_RULE_SNAPSHOT,
  quoteUnderRule,
  tryResolve,
} from "@/engine/rules";

/**
 * ASSUMPTIONS, stated rather than buried.
 *
 *  - The operator is a co-producer taking 60% of the post-affiliate remainder.
 *    That is the canonical fixture's shape (`CANONICAL_SALE_FACTS`), and the
 *    corpus's receipts were generated from it.
 *  - The producer of record is a US entity, which is the only producer country
 *    the rule fixtures cover. `ImportRow` does not carry it; a platform report
 *    would not state our own country of establishment.
 */
export const OPERATOR_PARTY_ID = "pty_operator";
export const OPERATOR_CO_PRODUCER_PPM = 600_000;
export const PRODUCER_COUNTRY = "US";

/** Which platform an account belongs to. Unknown accounts are direct/owned checkout. */
export function platformOf(platformAccount: string): Platform {
  if (platformAccount.includes("hotmart")) return "hotmart";
  if (platformAccount.includes("udemy")) return "udemy";
  return "direct";
}

const absMinor = (minor: string): bigint => {
  const v = BigInt(minor);
  return v < 0n ? -v : v;
};

/** The facts of a reported sale, in the shape the rules engine wants. */
export function saleFactsOf(row: ImportRow): SaleFacts {
  const affiliate = row.affiliatePartyId;
  return {
    platform: platformOf(row.platformAccount),
    productType: "digital_course",
    producerCountry: PRODUCER_COUNTRY,
    buyerCountry: row.buyerCountry,
    currency: row.currency,
    paymentMethod: row.paymentMethod,
    occurredAt: isoInstant(row.occurredAt),
    gross: money(absMinor(row.grossMinor), row.currency),
    ...(affiliate === undefined ? {} : { affiliate: { partyId: affiliate } }),
    coProducers: [{ partyId: OPERATOR_PARTY_ID, ratePpm: OPERATOR_CO_PRODUCER_PPM }],
  };
}

export interface QuotedSale {
  readonly rule: SettlementRule;
  readonly quote: SettlementQuote;
  readonly facts: SaleFacts;
}

/**
 * Quote a reported sale, LENIENTLY. `tryResolve` is the ingestion door: no rule
 * means `null`, never a throw. A throwing engine also degrades to `null` —
 * an engine bug must not be able to reject an authoritative import.
 */
export function quoteReportedSale(row: ImportRow): QuotedSale | null {
  if (row.eventType !== "sale") return null;
  try {
    const facts = saleFactsOf(row);
    const rule = tryResolve(
      DEFAULT_RULE_SNAPSHOT,
      {
        platform: facts.platform,
        productType: facts.productType,
        producerCountry: facts.producerCountry,
        buyerCountry: facts.buyerCountry,
        currency: facts.currency,
        paymentMethod: facts.paymentMethod,
      },
      facts.occurredAt,
    );
    if (rule === null) return null;
    return { rule, quote: quoteUnderRule(facts, rule), facts };
  } catch {
    return null;
  }
}

/** The operator's share of a set of settlement lines. Sums in minor units only. */
export function operatorShareOf(lines: readonly SettlementLine[], currency: string): Money {
  const mine = lines.filter(
    (line) => line.kind === "co_producer" && line.partyId === OPERATOR_PARTY_ID,
  );
  if (mine.length === 0) return money(0n, currency);
  return sumMoney(mine.map((l) => l.amount), currency);
}

/** The reported line the corpus's report format states: the operator's receipt. */
export function reportedOperatorLine(row: ImportRow): SettlementLine {
  return {
    kind: "co_producer",
    code: CO_PRODUCER_LINE_CODE,
    partyId: OPERATOR_PARTY_ID,
    amount: money(BigInt(row.operatorReceiptMinor), row.currency),
  };
}

const MS_PER_DAY = 86_400_000;

export function ageDaysBetween(occurredAt: string, importedAt: string): number {
  const from = Date.parse(occurredAt);
  const to = Date.parse(importedAt);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return 0;
  return Math.max(0, Math.floor((to - from) / MS_PER_DAY));
}

export interface ReconcileInput {
  readonly row: ImportRow;
  readonly eventId: LedgerEventId;
  readonly importedAt: ISOInstant;
  /** The STORED sale this row reverses, when it reverses one. */
  readonly reversedSale?: LedgerEvent | undefined;
}

/**
 * Classify one imported row.
 *
 * `unvalidated` is a first-class, expected outcome here — "we accepted this and
 * could not check it" — and it is returned for a missing rule, for a movement
 * that has no settlement quote at all (a reserve), and for a reversal whose
 * original is not in the ledger. None of those block anything.
 */
export function reconcileImportedRow(input: ReconcileInput): ReconciliationResult {
  const { row, eventId, importedAt, reversedSale } = input;
  const ageDays = ageDaysBetween(row.occurredAt, importedAt);
  const reportedNet = money(BigInt(row.operatorReceiptMinor), row.currency);

  if (row.eventType === "reserve_hold" || row.eventType === "reserve_release") {
    return {
      eventId,
      status: "unvalidated",
      reasonCode: "UNVALIDATED_MISSING_FACTS",
      reportedNet,
      ageDays,
      note:
        "A reserve movement reclassifies cash and carries no settlement quote, so there is " +
        "nothing to validate it against. The reported amount stands.",
    };
  }

  if (row.eventType === "refund" || row.eventType === "chargeback") {
    if (reversedSale === undefined || reversedSale.kind !== "sale_reported") {
      return {
        eventId,
        status: "unvalidated",
        reasonCode: "UNVALIDATED_MISSING_FACTS",
        reportedNet,
        ageDays,
        note:
          "The original sale this reverses is not in the ledger, so the reversal cannot be " +
          "checked against stored lines. It was accepted as reported.",
      };
    }
    // A refund reverses the STORED lines. It is never re-quoted under current rules.
    const expected = negateMoney(operatorShareOf(reversedSale.lines, row.currency));
    const variance = money(toMinor(reportedNet) - toMinor(expected), row.currency);
    if (toMinor(variance) === 0n) {
      return {
        eventId,
        status: "matched",
        reasonCode: "MATCHED",
        reportedNet,
        quotedNet: expected,
        variance,
        ageDays,
        note: "Reverses the stored original lines exactly.",
      };
    }
    return {
      eventId,
      status: "variance",
      reasonCode: "VARIANCE_AMOUNT",
      reportedNet,
      quotedNet: expected,
      variance,
      ageDays,
      note: "The reported reversal differs from the stored original lines it should reverse.",
    };
  }

  const quoted = quoteReportedSale(row);
  if (quoted === null) {
    return {
      eventId,
      status: "unvalidated",
      reasonCode: "UNVALIDATED_NO_RULE",
      reportedNet,
      ageDays,
      note:
        "No settlement rule is on file for these dimensions and date. The import was accepted " +
        "and recorded; it was not validated.",
    };
  }

  const quotedShare = operatorShareOf(quoted.quote.lines, row.currency);
  const variance = money(toMinor(reportedNet) - toMinor(quotedShare), row.currency);
  if (toMinor(variance) === 0n) {
    return {
      eventId,
      status: "matched",
      reasonCode: "MATCHED",
      reportedNet,
      quotedNet: quotedShare,
      variance,
      ageDays,
      note: `Reported receipt matches the quote under rule ${quoted.rule.id} to the minor unit.`,
    };
  }
  return {
    eventId,
    status: "variance",
    reasonCode: "VARIANCE_AMOUNT",
    reportedNet,
    quotedNet: quotedShare,
    variance,
    ageDays,
    note:
      `Reported receipt differs from the co-producer share quoted under rule ${quoted.rule.id}. ` +
      "The reported amount is authoritative; the quote is the opinion.",
  };
}
