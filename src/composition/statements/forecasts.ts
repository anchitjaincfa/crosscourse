/**
 * Forecast vs actual — and the claim this surface is careful NOT to make.
 *
 * THIS IS NOT CALIBRATION. Every number on the forecast side of the comparison
 * came from declared assumptions run over a synthetic corpus. Synthetic history
 * cannot validate a model: an accuracy score computed against invented actuals
 * measures the invention, not the forecast. So there is no hit rate here, no
 * Brier score, no reliability curve, no "forecast accuracy" percentage, and
 * nothing in this module returns one.
 *
 * What the surface DOES demonstrate is a discipline that is worth something on
 * its own: the forecast was frozen — inputs, rules, engine version, seed, draws
 * and a SHA-256 digest — BEFORE the fact, so the number being compared against
 * is provably the number that was believed at the time. A later corpus edit
 * cannot reprice it, and the digest re-derived from the stored canonical JSON
 * proves the record was not rewritten.
 *
 * A frozen snapshot is immutable. An attempt to edit one is refused with
 * `FROZEN_SNAPSHOT`; the correct move is a new forecast, which will carry its
 * own digest and its own date.
 */
import {
  VARIANCE_CAUSE_LABEL,
  money,
  refused,
  toMinor,
  type AccountCode,
  type Experiment,
  type ForecastSnapshot,
  type ISODate,
  type JournalEntry,
  type Money,
  type VarianceCause,
  type WriteOutcome,
} from "@/contracts";
import { verifySnapshot } from "@/engine/forecast/snapshot";

/* ----------------------------------------------------------- frozen record */

export interface FrozenSnapshotView {
  readonly snapshot: ForecastSnapshot;
  /** SHA-256 re-derived from the stored canonical JSON. Must always match. */
  readonly digestVerified: boolean;
  readonly digestShort: string;
  readonly inputBytes: number;
  readonly ruleBytes: number;
}

export function frozenSnapshotView(snapshot: ForecastSnapshot): FrozenSnapshotView {
  return {
    snapshot,
    digestVerified: verifySnapshot(snapshot),
    digestShort: `${snapshot.sha256.slice(0, 12)}…${snapshot.sha256.slice(-8)}`,
    inputBytes: snapshot.inputCanonicalJson.length,
    ruleBytes: snapshot.ruleCanonicalJson.length,
  };
}

/**
 * The refusal a frozen snapshot returns to any edit attempt.
 *
 * The repository refuses the same way (`freeze` on an existing id returns
 * `FROZEN_SNAPSHOT`, and migration 0002 refuses in the database as well). This
 * is the surface's copy of that answer, so an operator sees the refusal on the
 * page instead of discovering it after they thought they had changed something.
 */
export function refuseSnapshotEdit(snapshot: ForecastSnapshot): WriteOutcome<ForecastSnapshot> {
  return refused<ForecastSnapshot>(
    "FROZEN_SNAPSHOT",
    `Snapshot ${snapshot.id} was frozen at ${snapshot.frozenAt} with digest ${snapshot.sha256}. ` +
      "Editing it would silently reprice a past decision. Create a new forecast instead.",
  );
}

/* ------------------------------------------------------ actuals comparison */

/** Expense accounts that reduce contribution. Reserves and payables do not. */
const CONTRIBUTION_EXPENSES: readonly AccountCode[] = [
  "platform_fee_expense",
  "affiliate_expense",
  "dispute_fee_expense",
  "production_cost",
  "marketing_cost",
  "support_cost",
];

export interface ActualVsForecast {
  /** Committed editions are compared on P50. There is no risk-adjusted P50. */
  readonly forecastContributionP50: Money;
  readonly forecastLossProbabilityPpm: number;
  readonly forecastPeakWorkingCapitalP90: Money;
  /** Posted-to-date, from the operator's own journals. Not extrapolated. */
  readonly actualContributionToDate: Money;
  readonly revenueToDate: Money;
  readonly expensesToDate: Money;
  readonly delta: Money;
  readonly journalCount: number;
  readonly postedThrough: string | null;
}

/**
 * Actuals from posted double-entry journals, not from a re-run of the model.
 *
 * Positive postings are debits and negative are credits, so revenue arrives as
 * a credit and is negated. This is a TO-DATE figure over whatever has actually
 * posted; it is deliberately not annualised, not run-rated and not projected
 * forward to the snapshot's horizon, because doing any of those would make the
 * comparison a forecast against a forecast.
 */
export function compareActualsToSnapshot(
  snapshot: ForecastSnapshot,
  journals: readonly JournalEntry[],
): ActualVsForecast {
  let revenue = 0n;
  let expenses = 0n;
  let postedThrough: string | null = null;

  for (const entry of journals) {
    if (entry.tenantId !== snapshot.tenantId) continue;
    if (snapshot.editionId !== undefined && entry.editionId !== snapshot.editionId) continue;
    if (postedThrough === null || entry.occurredAt > postedThrough) postedThrough = entry.occurredAt;
    for (const posting of entry.postings) {
      if (posting.account === "revenue") revenue += -toMinor(posting.amount);
      else if (CONTRIBUTION_EXPENSES.includes(posting.account)) expenses += toMinor(posting.amount);
    }
  }

  const actual = revenue - expenses;
  const forecast = toMinor(snapshot.result.contributionP50);
  return {
    forecastContributionP50: snapshot.result.contributionP50,
    forecastLossProbabilityPpm: snapshot.result.lossProbabilityPpm,
    forecastPeakWorkingCapitalP90: snapshot.result.peakWorkingCapitalP90,
    actualContributionToDate: money(actual),
    revenueToDate: money(revenue),
    expensesToDate: money(expenses),
    delta: money(actual - forecast),
    journalCount: journals.length,
    postedThrough,
  };
}

/* ------------------------------------------------------------- miss causes */

/**
 * An operator's annotation of WHY a launch missed. A closed taxonomy from
 * `@/contracts`, deliberately: free-text causes cannot be counted, and a cause
 * that cannot be counted teaches nobody anything.
 *
 * This is an attribution, not an inference. Nothing here claims the cause
 * produced the miss; it records what a named operator concluded, and the
 * grouping below counts those conclusions and nothing else.
 */
export interface VarianceAnnotation {
  readonly snapshotId: string;
  readonly cause: VarianceCause;
  readonly note: string;
  readonly recordedAt: string;
}

export interface VarianceGroup {
  readonly cause: VarianceCause;
  readonly label: string;
  readonly count: number;
  readonly notes: readonly string[];
}

/**
 * Group annotations by cause, ordered by count then by the contract's own
 * declaration order, so the same input always produces the same order.
 */
export function groupVarianceByCause(
  annotations: readonly VarianceAnnotation[],
): readonly VarianceGroup[] {
  const order = Object.keys(VARIANCE_CAUSE_LABEL) as VarianceCause[];
  const byCause = new Map<VarianceCause, string[]>();
  for (const a of annotations) {
    const existing = byCause.get(a.cause);
    if (existing) existing.push(a.note);
    else byCause.set(a.cause, [a.note]);
  }
  const groups: VarianceGroup[] = [];
  for (const cause of order) {
    const notes = byCause.get(cause);
    if (notes === undefined) continue;
    groups.push({ cause, label: VARIANCE_CAUSE_LABEL[cause], count: notes.length, notes });
  }
  groups.sort((a, b) => (b.count - a.count) || (order.indexOf(a.cause) - order.indexOf(b.cause)));
  return groups;
}

/* ------------------------------------------------------------- experiments */

export const EXPERIMENT_DECISION_LABEL: Readonly<Record<Experiment["decision"], string>> = {
  running: "Running",
  continue: "Continue",
  kill: "Kill",
  scale: "Scale",
};

export interface ExperimentView {
  readonly experiment: Experiment;
  readonly decisionLabel: string;
  readonly deadlinePassed: boolean;
  readonly open: boolean;
}

/**
 * A launch as a killable hypothesis: a claim, a deadline, a loss limit and a
 * decision. NO CAUSAL CLAIM IS MADE ANYWHERE. There is no control group, no
 * counterfactual and no lift; a kill decision records that the operator stopped
 * spending, not that the hypothesis was disproved.
 */
export function experimentViews(
  experiments: readonly Experiment[],
  asOf: ISODate,
): readonly ExperimentView[] {
  return experiments.map((experiment) => ({
    experiment,
    decisionLabel: EXPERIMENT_DECISION_LABEL[experiment.decision],
    deadlinePassed: experiment.deadline < asOf,
    open: experiment.decision === "running" || experiment.decision === "continue",
  }));
}
