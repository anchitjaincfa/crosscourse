/**
 * The view model for one stored statement.
 *
 * Pages stay thin: NO page in this workstream computes a money figure. Every
 * arithmetic step a counterparty might want to check — the withholding basis,
 * the effective rate implied by a declared amount, whether the net actually
 * equals basis minus withholding, whether the lines sum to the net — happens
 * here, once, in bigint, and arrives at the page as a rendered fact plus a
 * boolean saying whether it ties out.
 *
 * The checks are not decoration. A statement whose own lines do not sum to its
 * own net is a statement that must say so on its face rather than be quietly
 * rendered as though it balanced.
 */
import {
  money,
  toMinor,
  type AuthContext,
  type Money,
  type Ppm,
  type Statement,
} from "@/contracts";
import { payoutActionView, type PayoutActionView } from "./payouts";
import { calculateWithholding, effectiveRatePpm, type WithholdingCalculation } from "./withholding";

export interface StatementView {
  readonly statement: Statement;
  /** Gross earned less refunds reversed: what withholding was applied to. */
  readonly basis: Money;
  /**
   * The rate implied by the declared amount over the basis. The declaration
   * event itself sits behind `ledger.read`, which a counterparty does not hold,
   * so this is how they can still check the figure. Null on a zero basis.
   */
  readonly impliedRatePpm: Ppm | null;
  /** basis - withholdingDeclared, recomputed rather than trusted. */
  readonly recomputedNetPayable: Money;
  readonly netPayableTiesOut: boolean;
  /** The statement's own lines, summed. Must equal netPayable. */
  readonly lineTotal: Money;
  readonly linesTieOut: boolean;
  readonly excludedUnreconciledCount: number;
  readonly hasExclusions: boolean;
  readonly payout: PayoutActionView;
}

export function statementView(ctx: AuthContext, statement: Statement): StatementView {
  const basisMinor = toMinor(statement.grossEarned) - toMinor(statement.refundsReversed);
  const basis = money(basisMinor, statement.grossEarned.currency);
  const withheld = toMinor(statement.withholdingDeclared);
  const recomputed = money(basisMinor - withheld, basis.currency);
  const lineTotalMinor = statement.lines.reduce((sum, l) => sum + toMinor(l.amount), 0n);

  return {
    statement,
    basis,
    impliedRatePpm: effectiveRatePpm(basis, statement.withholdingDeclared),
    recomputedNetPayable: recomputed,
    netPayableTiesOut: toMinor(recomputed) === toMinor(statement.netPayable),
    lineTotal: money(lineTotalMinor, basis.currency),
    linesTieOut: lineTotalMinor === toMinor(statement.netPayable),
    excludedUnreconciledCount: statement.excludedUnreconciledCount,
    hasExclusions: statement.excludedUnreconciledCount > 0,
    payout: payoutActionView(ctx, statement),
  };
}

/**
 * A "what would this rate deduct" preview.
 *
 * CROSSCOURSE MAKES NO TAX DETERMINATION. This takes a rate the operator typed,
 * shows the multiplication, and stores nothing. It exists so the arithmetic on
 * a statement is something a counterparty can reproduce, not something they
 * have to accept.
 */
export function withholdingPreview(
  view: StatementView,
  declaredRatePpm: Ppm,
): WithholdingCalculation {
  return calculateWithholding(view.basis, declaredRatePpm, "Gross earned less refunds reversed");
}

/** Totals across the statements this role may see. Never across parties it may not. */
export interface StatementTotals {
  readonly count: number;
  readonly grossEarned: Money;
  readonly refundsReversed: Money;
  readonly withholdingDeclared: Money;
  readonly netPayable: Money;
  readonly excludedUnreconciledCount: number;
  readonly untiedCount: number;
}

export function statementTotals(views: readonly StatementView[]): StatementTotals {
  let gross = 0n;
  let refunds = 0n;
  let withholding = 0n;
  let net = 0n;
  let excluded = 0;
  let untied = 0;
  for (const v of views) {
    gross += toMinor(v.statement.grossEarned);
    refunds += toMinor(v.statement.refundsReversed);
    withholding += toMinor(v.statement.withholdingDeclared);
    net += toMinor(v.statement.netPayable);
    excluded += v.statement.excludedUnreconciledCount;
    if (!v.netPayableTiesOut || !v.linesTieOut) untied += 1;
  }
  return {
    count: views.length,
    grossEarned: money(gross),
    refundsReversed: money(refunds),
    withholdingDeclared: money(withholding),
    netPayable: money(net),
    excludedUnreconciledCount: excluded,
    untiedCount: untied,
  };
}
