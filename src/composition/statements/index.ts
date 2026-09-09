/**
 * View models for statements, payouts, forecast-vs-actual and the counterparty
 * portal.
 *
 * The rule this folder exists to enforce: NO PAGE COMPUTES A MONEY FIGURE. A
 * page in `src/app/(app)/statements`, `/forecasts` or `/portal` reads a view
 * model from here and renders it. Every multiplication, subtraction, exclusion
 * and tie-out check happens in this layer, in `bigint` minor units, where it can
 * be unit-tested without a browser, a database or a request scope.
 */
export {
  assembleStatement,
  accountForLine,
  accountLabel,
  partyShareOf,
  EXCLUSION_COPY,
  type AssemblyInput,
  type AssembledStatement,
  type ExcludedEvent,
  type ExclusionReason,
} from "./statement-assembly";

export {
  calculateWithholding,
  effectiveRatePpm,
  parseDeclaredRatePpm,
  withholdingAmount,
  type WithholdingCalculation,
} from "./withholding";

export {
  statementTotals,
  statementView,
  withholdingPreview,
  type StatementTotals,
  type StatementView,
} from "./statement-view";

export {
  evaluatePayoutTransition,
  parsePayoutState,
  payoutActionView,
  PAYOUT_STATE_COPY,
  PAYOUT_STATE_LABEL,
  type PayoutActionView,
} from "./payouts";

export {
  assertOwnParty,
  loadPortalStatement,
  loadPortalView,
  type PortalView,
} from "./portal";

export {
  compareActualsToSnapshot,
  experimentViews,
  frozenSnapshotView,
  groupVarianceByCause,
  refuseSnapshotEdit,
  EXPERIMENT_DECISION_LABEL,
  type ActualVsForecast,
  type ExperimentView,
  type FrozenSnapshotView,
  type VarianceAnnotation,
  type VarianceGroup,
} from "./forecasts";

export {
  loadForecastsWorkspace,
  loadPortalWorkspace,
  loadStatementDetail,
  loadStatementsWorkspace,
  statementsRepositories,
  type ForecastsWorkspace,
  type PortalWorkspace,
  type StatementDetail,
  type StatementsWorkspace,
} from "./load";
