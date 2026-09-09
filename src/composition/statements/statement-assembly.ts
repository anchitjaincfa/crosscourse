/**
 * Statement assembly.
 *
 * ONE RULE ABOVE ALL: a statement is assembled ONLY from reconciled
 * transactions, and every transaction it left out is counted and named. A
 * statement that quietly omits money is worse than no statement — the
 * counterparty discovers the gap later, and from then on every figure you send
 * them is a claim rather than a fact.
 *
 * What counts as reconciled here:
 *   - `matched`      INCLUDED. Reported settlement ties out to the quote.
 *   - `variance`     EXCLUDED. The reported net and the quoted net disagree;
 *                    you do not pay a counterparty off a line that does not tie
 *                    out. It is excluded until someone resolves it, and it is
 *                    shown, with its reason code, on the statement.
 *   - `unvalidated`  EXCLUDED. No rule was on file, so nothing was checked.
 *                    (`unvalidated` never blocks an IMPORT — imported amounts
 *                    are authoritative — but "we recorded it" is not "we
 *                    checked it", and only the latter belongs on a payable.)
 *   - no result      EXCLUDED. Absence of evidence is not reconciliation.
 *
 * Money is `bigint` minor units throughout, via the helpers in `@/contracts`.
 * The assembled lines are asserted to sum to `netPayable`; if they ever do not,
 * that is a thrown invariant, not a rendered number.
 */
import {
  ACCOUNT_LABEL,
  asId,
  money,
  require_,
  toMinor,
  type AccountCode,
  type ISOInstant,
  type LedgerEvent,
  type LedgerEventId,
  type Money,
  type PartyId,
  type PayoutState,
  type Ppm,
  type ReconciliationResult,
  type ReconciliationStatus,
  type SettlementLine,
  type Statement,
  type StatementLine,
  type TenantId,
} from "@/contracts";
import { calculateWithholding, type WithholdingCalculation } from "./withholding";

/** Why a transaction in the period did not make it onto the statement. */
export type ExclusionReason = "variance" | "unvalidated" | "not_reconciled";

export interface ExcludedEvent {
  readonly eventId: LedgerEventId;
  readonly occurredAt: ISOInstant;
  readonly reason: ExclusionReason;
  /** The reconciliation reason code, when a result exists at all. */
  readonly reasonCode: string | null;
  /** The party's own share of this event, so the size of the gap is visible. */
  readonly partyAmount: Money;
}

export interface AssemblyInput {
  readonly tenantId: TenantId;
  readonly partyId: PartyId;
  readonly partyName: string;
  readonly periodFrom: ISOInstant;
  readonly periodTo: ISOInstant;
  readonly events: readonly LedgerEvent[];
  readonly reconciliation: readonly ReconciliationResult[];
  /** Operator-declared. Absent means no withholding was declared, not zero tax. */
  readonly declaredRatePpm?: Ppm;
  readonly declaredBasis?: string;
  readonly payoutState?: PayoutState;
  readonly statementId?: string;
}

export interface AssembledStatement {
  readonly statement: Statement;
  readonly excluded: readonly ExcludedEvent[];
  readonly includedEventIds: readonly LedgerEventId[];
  readonly withholding: WithholdingCalculation;
}

/**
 * Which payable account a settlement line lands in.
 *
 * The producer residual is the rights holder's; affiliate and co-producer
 * shares are a local partner's. Tax lines are a withholding payable. Platform
 * fees never appear on a counterparty statement — they came out of the gross
 * before anybody's share existed.
 */
export function accountForLine(line: SettlementLine): AccountCode | null {
  switch (line.kind) {
    case "producer":
      return "rights_holder_payable";
    case "affiliate":
    case "co_producer":
      return "partner_payable";
    case "tax":
      return "withholding_payable";
    case "platform_fee":
      return null;
    default:
      return null;
  }
}

const at = (t: ISOInstant): number => Date.parse(t);

const inPeriod = (t: ISOInstant, from: ISOInstant, to: ISOInstant): boolean => {
  const v = at(t);
  return v >= at(from) && v <= at(to);
};

/** The party's own share of one event. Platform fees are never anybody's share. */
export function partyShareOf(event: LedgerEvent, partyId: PartyId): bigint {
  if (event.kind === "sale_reported" || event.kind === "refund_reported" || event.kind === "chargeback_reported") {
    let total = 0n;
    for (const line of event.lines) {
      if (line.partyId !== partyId) continue;
      if (accountForLine(line) === null) continue;
      total += toMinor(line.amount);
    }
    return total;
  }
  if (event.kind === "withholding_declared" && event.partyId === partyId) {
    return toMinor(event.amount);
  }
  return 0n;
}

const namesParty = (event: LedgerEvent, partyId: PartyId): boolean => {
  if (event.kind === "sale_reported" || event.kind === "refund_reported" || event.kind === "chargeback_reported") {
    return event.lines.some((l) => l.partyId === partyId && accountForLine(l) !== null);
  }
  if (event.kind === "withholding_declared" || event.kind === "payout_marked") {
    return event.partyId === partyId;
  }
  return false;
};

function exclusionFor(status: ReconciliationStatus | null): ExclusionReason | null {
  if (status === "matched") return null;
  if (status === "variance") return "variance";
  if (status === "unvalidated") return "unvalidated";
  return "not_reconciled";
}

/**
 * Assemble one counterparty statement for one period.
 *
 * Deterministic and pure: same events in, same statement out. It reads no
 * clock, no repository and no corpus, which is what makes it testable against
 * the canonical figures.
 */
export function assembleStatement(input: AssemblyInput): AssembledStatement {
  const { partyId, periodFrom, periodTo } = input;
  const byEvent = new Map<string, ReconciliationResult>();
  for (const r of input.reconciliation) byEvent.set(r.eventId, r);

  const included: LedgerEvent[] = [];
  const excluded: ExcludedEvent[] = [];

  for (const event of input.events) {
    if (event.tenantId !== input.tenantId) continue;
    if (!inPeriod(event.occurredAt, periodFrom, periodTo)) continue;
    if (!namesParty(event, partyId)) continue;

    // A payout record is a state change, not earned money. It never adds to a
    // statement total, and it is never "excluded" either.
    if (event.kind === "payout_marked") continue;

    // A declared withholding is the operator's own declaration, not a platform
    // transaction, so it is not subject to reconciliation.
    if (event.kind === "withholding_declared") {
      included.push(event);
      continue;
    }

    const result = byEvent.get(event.id) ?? null;
    const reason = exclusionFor(result?.status ?? null);
    if (reason === null) {
      included.push(event);
      continue;
    }
    excluded.push({
      eventId: event.id,
      occurredAt: event.occurredAt,
      reason,
      reasonCode: result?.reasonCode ?? null,
      partyAmount: money(partyShareOf(event, partyId)),
    });
  }

  let grossMinor = 0n;
  let refundsMinor = 0n;
  let declaredWithholdingMinor = 0n;
  let saleCount = 0;
  let refundCount = 0;
  let withholdingCount = 0;
  // Carried off the declaration event so the surface reports the rate the
  // operator actually declared. Reporting 0 here because the amount arrived on
  // an event rather than as an argument would be a silently wrong figure in a
  // field named `declaredRatePpm`.
  let declaredRatePpmOnEvent: Ppm | null = null;
  let declaredBasisOnEvent: string | null = null;

  for (const event of included) {
    if (event.kind === "sale_reported") {
      grossMinor += partyShareOf(event, partyId);
      saleCount += 1;
    } else if (event.kind === "refund_reported" || event.kind === "chargeback_reported") {
      // A refund REVERSES the stored original lines. The stored reversal lines
      // are already signed as the reversal; `refundsReversed` is reported as a
      // positive magnitude and subtracted, so the statement reads the way a
      // counterparty expects it to.
      const share = partyShareOf(event, partyId);
      refundsMinor += share < 0n ? -share : share;
      refundCount += 1;
    } else if (event.kind === "withholding_declared") {
      declaredWithholdingMinor += partyShareOf(event, partyId);
      if (declaredRatePpmOnEvent === null) declaredRatePpmOnEvent = event.declaredRatePpm;
      if (declaredBasisOnEvent === null) declaredBasisOnEvent = event.declaredBasis;
      withholdingCount += 1;
    }
  }

  const basis = money(grossMinor - refundsMinor);

  // A declared rate is applied ONLY when no withholding was declared as an
  // event. Two sources for one figure is how two surfaces end up disagreeing.
  const withholding: WithholdingCalculation =
    withholdingCount > 0
      ? {
          basis,
          declaredRatePpm: declaredRatePpmOnEvent ?? 0,
          declaredBasis:
            declaredBasisOnEvent ?? input.declaredBasis ?? "Declared by the operator on the ledger",
          amount: money(declaredWithholdingMinor),
          netAfterWithholding: money(toMinor(basis) - declaredWithholdingMinor),
          formula: `${declaredWithholdingMinor} minor declared directly on ${withholdingCount} withholding event(s)`,
        }
      : calculateWithholding(
          basis,
          input.declaredRatePpm ?? 0,
          input.declaredBasis ?? "Gross earned less refunds reversed",
        );

  const withholdingMinor = toMinor(withholding.amount);
  const netMinor = toMinor(basis) - withholdingMinor;

  const lines: StatementLine[] = [];
  const earnedAccount = earnedAccountFor(included, partyId);
  if (saleCount > 0 || grossMinor !== 0n) {
    lines.push({
      label: "Earned on reconciled sales",
      account: earnedAccount,
      amount: money(grossMinor),
      eventCount: saleCount,
    });
  }
  if (refundCount > 0 || refundsMinor !== 0n) {
    lines.push({
      label: "Refunds and chargebacks reversed",
      account: earnedAccount,
      amount: money(-refundsMinor),
      eventCount: refundCount,
    });
  }
  if (withholdingMinor !== 0n) {
    lines.push({
      label: "Withholding declared by the operator",
      account: "withholding_payable",
      amount: money(-withholdingMinor),
      eventCount: withholdingCount,
    });
  }

  const linesTotal = lines.reduce((sum, l) => sum + toMinor(l.amount), 0n);
  require_(
    linesTotal === netMinor,
    `statement lines (${linesTotal}) must sum to net payable (${netMinor})`,
  );

  const statement: Statement = {
    id: asId<"Statement">(input.statementId ?? `stm_${partyId}_${periodFrom.slice(0, 10)}`),
    tenantId: input.tenantId,
    partyId,
    partyName: input.partyName,
    periodFrom,
    periodTo,
    lines,
    grossEarned: money(grossMinor),
    refundsReversed: money(refundsMinor),
    withholdingDeclared: money(withholdingMinor),
    netPayable: money(netMinor),
    payoutState: input.payoutState ?? "draft",
    excludedUnreconciledCount: excluded.length,
  };

  return {
    statement,
    excluded,
    includedEventIds: included.map((e) => e.id),
    withholding,
  };
}

/** Which payable this party's earnings sit in, from the lines that named them. */
function earnedAccountFor(events: readonly LedgerEvent[], partyId: PartyId): AccountCode {
  for (const event of events) {
    if (event.kind !== "sale_reported") continue;
    for (const line of event.lines) {
      if (line.partyId !== partyId) continue;
      const account = accountForLine(line);
      if (account !== null && account !== "withholding_payable") return account;
    }
  }
  return "partner_payable";
}

export const accountLabel = (code: AccountCode): string => ACCOUNT_LABEL[code];

export const EXCLUSION_COPY: Readonly<Record<ExclusionReason, string>> = {
  variance: "Reported net differs from the quoted net. Excluded until the difference is resolved.",
  unvalidated: "No settlement rule was on file, so this transaction was recorded but not validated.",
  not_reconciled: "No reconciliation result exists for this transaction.",
};
