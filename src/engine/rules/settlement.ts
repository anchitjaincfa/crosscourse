/**
 * Crosscourse — the settlement seam. FROZEN ORDER.
 *
 * This is the one piece of arithmetic every other workstream depends on, and it
 * has exactly one correct order, stated in `SETTLEMENT_ORDER` and proved by
 * `src/contracts/fixtures/canonical-lifecycle.ts`:
 *
 *   1. platform fees come out of the commissionable GROSS       -> NET
 *   2. the affiliate is paid on the NET, not the gross
 *   3. co-producers are paid on the POST-AFFILIATE REMAINDER
 *   4. the producer takes the residual and absorbs all rounding
 *
 * The bug this file exists to prevent: paying the affiliate on the gross. On
 * the canonical sale that pays 4000 instead of 3564 and silently misstates
 * every downstream number — contribution, statements, payouts, all of it.
 *
 * Two behaviours that are deliberate and must not be "fixed" later:
 *
 *  - `quoteSettlement` FAILS CLOSED and never clamps. A negative net throws; it
 *    is not `Math.max(0, ...)`-ed into looking plausible.
 *  - `validateReportedSettlement` NEVER THROWS. It runs on the import path,
 *    where the reported amounts are authoritative and our quote is the opinion.
 *    A missing rule, missing facts or an internal error all degrade to
 *    `unvalidated`. An import is never blocked by our inability to price it.
 */
import { money, require_, toMinor } from "@/contracts";
import type {
  ISOInstant,
  LedgerEventId,
  Money,
  PlatformRuleSnapshot,
  ReconciliationResult,
  ReconciliationReasonCode,
  SaleFacts,
  SettlementLine,
  SettlementQuote,
  SettlementRule,
} from "@/contracts";
import { allocateResidual, conserves, roundByRule, sumMinor, sumPpm } from "@/engine/money";
import { resolveExact, tryResolve } from "./snapshot";
import type { SettlementDimensions } from "./snapshot";

/**
 * Line codes. The platform-fee codes come from the rule's `FeeSpec.code`, so
 * only the three computed lines are named here. These strings are asserted by
 * the canonical fixture; changing one is a breaking change to every consumer.
 */
export const AFFILIATE_LINE_CODE = "affiliate_commission" as const;
export const CO_PRODUCER_LINE_CODE = "co_producer_share" as const;
export const PRODUCER_LINE_CODE = "producer_residual" as const;

/**
 * ASSUMPTION. `SaleFacts` (frozen) names the affiliate and the co-producers but
 * not the producer, because in this model the producer is whoever is left: the
 * rights holder. The canonical fixture expects `pty_rights_holder` on the
 * residual line, so that is the party id used. If a future wave needs a
 * per-edition producer party, it belongs on `SaleFacts` in `src/contracts`, not
 * as a parameter smuggled into this seam.
 */
export const PRODUCER_PARTY_ID = "pty_rights_holder" as const;

const dimensionsOf = (facts: SaleFacts): SettlementDimensions => ({
  platform: facts.platform,
  productType: facts.productType,
  producerCountry: facts.producerCountry,
  buyerCountry: facts.buyerCountry,
  currency: facts.currency,
  paymentMethod: facts.paymentMethod,
});

/** A fee applies unless its payment-method filter or minimum gross excludes it. */
function feeApplies(
  fee: { readonly paymentMethods: readonly string[]; readonly minGross?: Money },
  facts: SaleFacts,
  gross: bigint,
): boolean {
  if (fee.paymentMethods.length > 0 && !fee.paymentMethods.includes(facts.paymentMethod)) {
    return false;
  }
  if (fee.minGross !== undefined && gross < toMinor(fee.minGross)) return false;
  return true;
}

/**
 * Quote the settlement for one sale under one rule snapshot.
 *
 * Fails closed: unmatched dimensions throw `NoRuleError` (`NO_RULE`). This is
 * the QUOTING path. Ingestion must not call it directly — see
 * `validateReportedSettlement`.
 */
export function quoteSettlement(
  facts: SaleFacts,
  snapshot: PlatformRuleSnapshot,
): SettlementQuote {
  const rule = resolveExact(snapshot, dimensionsOf(facts), facts.occurredAt);
  return quoteUnderRule(facts, rule);
}

/** The arithmetic, once a rule has been resolved. Exported for reuse and tests. */
export function quoteUnderRule(facts: SaleFacts, rule: SettlementRule): SettlementQuote {
  const currency = facts.gross.currency;
  require_(
    currency === facts.currency,
    `gross currency ${currency} does not match sale currency ${facts.currency}`,
  );
  require_(
    currency === rule.currency,
    `gross currency ${currency} does not match rule currency ${rule.currency}`,
  );

  const gross = toMinor(facts.gross);
  require_(gross >= 0n, `commissionable gross must be non-negative: ${gross}`);

  const mode = rule.rounding;
  const lines: SettlementLine[] = [];

  /* (a)+(b) platform fees, deducted from the commissionable gross. Each FeeSpec
     contributes BOTH a rate component and a fixed component; that is how a
     "9.9% + $1.00" schedule is expressed as two rows whose codes name the two
     halves the platform itself reports. */
  let feeTotal = 0n;
  for (const fee of rule.preCommissionFees) {
    if (!feeApplies(fee, facts, gross)) continue;
    require_(
      fee.fixed.currency === currency,
      `fee ${fee.code} fixed amount is ${fee.fixed.currency}, expected ${currency}`,
    );
    const amount = roundByRule(gross, fee.ratePpm, mode) + toMinor(fee.fixed);
    if (amount === 0n) continue;
    feeTotal += amount;
    lines.push({ kind: "platform_fee", code: fee.code, amount: money(amount, currency) });
  }

  const net = gross - feeTotal;
  // NEVER clamp. A fee schedule that eats more than the gross is bad rule data,
  // and a quote that hides it behind max(0, ...) is worse than a failed quote.
  require_(net >= 0n, `platform fees ${feeTotal} exceed gross ${gross}: net would be ${net}`);

  /* (c) affiliate commission — on the NET. This is the line the whole fixture
     exists to pin: on the gross it would be 4000, on the net it is 3564. */
  let affiliate = 0n;
  if (facts.affiliate !== undefined) {
    affiliate = roundByRule(net, rule.affiliateRatePpm, mode);
    require_(
      affiliate >= 0n && affiliate <= net,
      `affiliate commission ${affiliate} is not within [0, ${net}]`,
    );
    lines.push({
      kind: "affiliate",
      code: AFFILIATE_LINE_CODE,
      partyId: facts.affiliate.partyId,
      amount: money(affiliate, currency),
    });
  }

  /* (d) co-producers — on the post-affiliate remainder. */
  const remainder = net - affiliate;
  const rates = facts.coProducers.map((c) => c.ratePpm);
  const totalRate = sumPpm(rates, "co-producer rate");
  require_(
    totalRate <= 1_000_000,
    `co-producer rates total ${totalRate} ppm, which exceeds 100% of the remainder`,
  );

  const allocation = allocateResidual(remainder, rates, mode);
  require_(
    sumMinor(allocation.parts) <= remainder,
    `co-producer shares ${sumMinor(allocation.parts)} exceed the remainder ${remainder}`,
  );

  facts.coProducers.forEach((coProducer, i) => {
    const share = allocation.parts[i];
    require_(share !== undefined, `missing allocation for co-producer ${coProducer.partyId}`);
    if (share === 0n) return;
    lines.push({
      kind: "co_producer",
      code: CO_PRODUCER_LINE_CODE,
      partyId: coProducer.partyId,
      amount: money(share, currency),
    });
  });

  /* (e) the producer takes the residual, absorbing every rounding difference. */
  const producer = allocation.residual;
  lines.push({
    kind: "producer",
    code: PRODUCER_LINE_CODE,
    partyId: PRODUCER_PARTY_ID,
    amount: money(producer, currency),
  });

  // The whole point: the lines are an exact decomposition of the gross.
  conserves(gross, lines.map((l) => toMinor(l.amount)), "settlement");

  return {
    ruleSnapshotId: rule.id,
    gross: money(gross, currency),
    net: money(net, currency),
    lines,
  };
}

/* ---------------------------------------------------------- reconciliation */

/**
 * What an importer hands us. Deliberately NOT `SaleFacts`: a reported row is an
 * observation, may be incomplete, and its amounts are authoritative.
 */
export interface ReportedSettlement {
  readonly eventId: LedgerEventId;
  readonly occurredAt: ISOInstant;
  /** When the row was imported. Used only to age the reconciliation. */
  readonly importedAt?: ISOInstant;
  readonly gross: Money;
  readonly lines: readonly SettlementLine[];
  /** Reported net, when the platform states one. Otherwise derived from lines. */
  readonly net?: Money;
}

const MS_PER_DAY = 86_400_000;

function ageDaysOf(reported: ReportedSettlement): number {
  if (reported.importedAt === undefined) return 0;
  const from = Date.parse(reported.occurredAt);
  const to = Date.parse(reported.importedAt);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return 0;
  return Math.max(0, Math.floor((to - from) / MS_PER_DAY));
}

function unvalidated(
  reported: ReportedSettlement,
  reasonCode: ReconciliationReasonCode,
  note: string,
): ReconciliationResult {
  let reportedNet: Money;
  try {
    reportedNet = money(reportedNetOf(reported), reported.gross.currency);
  } catch {
    // Even the reported net is unreadable. Report the gross and say so; an
    // unreadable row is still an accepted row.
    reportedNet = reported.gross;
  }
  return {
    eventId: reported.eventId,
    status: "unvalidated",
    reasonCode,
    reportedNet,
    ageDays: ageDaysOf(reported),
    note,
  };
}

/** Reported net = gross less the reported platform fees, unless stated. */
function reportedNetOf(reported: ReportedSettlement): bigint {
  if (reported.net !== undefined) return toMinor(reported.net);
  const fees = sumMinor(
    reported.lines.filter((l) => l.kind === "platform_fee").map((l) => toMinor(l.amount)),
  );
  return toMinor(reported.gross) - fees;
}

/** Same codes, same amounts, same order. */
function sameLineStructure(
  reported: readonly SettlementLine[],
  quoted: readonly SettlementLine[],
): boolean {
  if (reported.length !== quoted.length) return false;
  return reported.every((line, i) => {
    const other = quoted[i];
    if (other === undefined) return false;
    return (
      line.code === other.code &&
      line.kind === other.kind &&
      line.partyId === other.partyId &&
      line.amount.currency === other.amount.currency &&
      toMinor(line.amount) === toMinor(other.amount)
    );
  });
}

/**
 * Compare an imported settlement against our quote.
 *
 * NEVER THROWS. `quote` may be `null`, which is what the ingestion path passes
 * when `tryResolve` found no rule; that is `unvalidated`, not a failure. Any
 * unexpected internal error also degrades to `unvalidated` rather than
 * propagating, because the alternative is a rejected authoritative import.
 */
export function validateReportedSettlement(
  reported: ReportedSettlement,
  quote: SettlementQuote | null | undefined,
): ReconciliationResult {
  try {
    if (quote === null || quote === undefined) {
      return unvalidated(
        reported,
        "UNVALIDATED_NO_RULE",
        "No settlement rule resolved for this row; the imported amounts stand as reported.",
      );
    }
    if (reported.lines.length === 0 && reported.net === undefined) {
      return unvalidated(
        reported,
        "UNVALIDATED_MISSING_FACTS",
        "Row carries neither settlement lines nor a reported net.",
      );
    }
    if (reported.gross.currency !== quote.gross.currency) {
      return unvalidated(
        reported,
        "UNVALIDATED_MISSING_FACTS",
        `Reported currency ${reported.gross.currency} differs from the quoted ` +
          `${quote.gross.currency}; there is no FX conversion in this ledger.`,
      );
    }

    const currency = reported.gross.currency;
    const reportedNet = reportedNetOf(reported);
    const quotedNet = toMinor(quote.net);
    const variance = reportedNet - quotedNet;

    const base = {
      eventId: reported.eventId,
      reportedNet: money(reportedNet, currency),
      quotedNet: money(quotedNet, currency),
      ageDays: ageDaysOf(reported),
    } as const;

    if (variance !== 0n) {
      return {
        ...base,
        status: "variance",
        reasonCode: "VARIANCE_AMOUNT",
        variance: money(variance, currency),
        note: `Reported net ${reportedNet} differs from quoted ${quotedNet}.`,
      };
    }
    if (!sameLineStructure(reported.lines, quote.lines)) {
      return {
        ...base,
        status: "variance",
        reasonCode: "VARIANCE_LINES",
        variance: money(0n, currency),
        note: "Net agrees but the reported line structure differs from the quote.",
      };
    }
    return { ...base, status: "matched", reasonCode: "MATCHED", variance: money(0n, currency) };
  } catch (error) {
    // Import paths do not get to fail. Ever.
    return unvalidated(
      reported,
      "UNVALIDATED_MISSING_FACTS",
      `Could not validate this row: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

/**
 * The whole ingestion door in one call: resolve leniently, quote only if a rule
 * exists, reconcile without ever throwing.
 */
export function reconcileImportedSale(
  facts: SaleFacts,
  reported: ReportedSettlement,
  snapshot: PlatformRuleSnapshot,
): ReconciliationResult {
  let quote: SettlementQuote | null = null;
  try {
    const rule = tryResolve(snapshot, dimensionsOf(facts), facts.occurredAt);
    quote = rule === null ? null : quoteUnderRule(facts, rule);
  } catch {
    quote = null;
  }
  return validateReportedSettlement(reported, quote);
}
