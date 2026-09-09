/**
 * Repository reads for the statements, forecasts and portal surfaces.
 *
 * Everything below takes the caller's own `AuthContext` and hands it to
 * `repositories(ctx)`. There is no second path to storage and no place here
 * where a wider context is constructed: what a role can read is decided in
 * `src/server/repositories`, and a read that returns nothing returns nothing
 * because the scoped transport reached no rows, not because a page hid them.
 *
 * A note on `Promise.all` below: several of these reads return `[]` for a
 * party-scoped role by design (a rights holder holds neither `ledger.read` nor
 * `production.read`). That empty array is the authorization working. The
 * surfaces say so explicitly rather than rendering a blank panel.
 */
import { can } from "@/contracts";
import type {
  AssumptionSet,
  AuthContext,
  Experiment,
  ForecastSnapshot,
  JournalEntry,
  LedgerEvent,
  ReconciliationResult,
  Repositories,
  Statement,
} from "@/contracts";
import { FIXTURE_CORPUS, getCorpusProvider, repositories, setCorpusProvider, storageIsWritable } from "@/server";
import { statementView, statementTotals, type StatementTotals, type StatementView } from "./statement-view";
import { loadPortalView, loadPortalStatement, type PortalView } from "./portal";

/**
 * TODO(integration) — DELETE THIS ONCE THE CORPUS SEAM IS WIRED.
 *
 * At the Wave-2 base SHA nothing calls `setCorpusProvider`, so read-only demo
 * mode serves `EMPTY_CORPUS` and every surface renders an empty page. This
 * fills that vacuum, and ONLY that vacuum:
 *
 *   - it runs lazily, on a request, never at module import;
 *   - it fires only when the injected provider is still the empty default, so
 *     the moment integration injects `@/corpus` this is a no-op forever;
 *   - it injects `FIXTURE_CORPUS` verbatim — the provider `src/server` already
 *     ships and documents for exactly this purpose — so if two Wave-2 surfaces
 *     do this, they converge on the same rows rather than fighting.
 *
 * It is not a substitute for the corpus and it never invents a figure: the
 * fixture's numbers are the canonical lifecycle's.
 */
function ensureDemoCorpus(): void {
  if (getCorpusProvider().corpusVersion === "empty") setCorpusProvider(FIXTURE_CORPUS);
}

/**
 * The ONLY way this workstream reaches storage.
 *
 * Every loader and every server action in `src/app/(app)/statements`,
 * `/forecasts` and `/portal` goes through here, so the demo-corpus shim above
 * can never be applied on the read path and forgotten on the write path.
 */
export function statementsRepositories(ctx: AuthContext): Repositories {
  ensureDemoCorpus();
  return repositories(ctx);
}

export interface StatementsWorkspace {
  readonly ctx: AuthContext;
  readonly writable: boolean;
  readonly views: readonly StatementView[];
  readonly totals: StatementTotals;
  /** Operator-only: `ledger.read` gates these. Empty for a counterparty. */
  readonly events: readonly LedgerEvent[];
  readonly reconciliation: readonly ReconciliationResult[];
  readonly canReadLedger: boolean;
}

export async function loadStatementsWorkspace(ctx: AuthContext): Promise<StatementsWorkspace> {
  const repos = statementsRepositories(ctx);
  const [statements, events, reconciliation] = await Promise.all([
    repos.ledger.listStatements(ctx),
    repos.ledger.listEvents(ctx),
    repos.ledger.listReconciliation(ctx),
  ]);
  const views = statements.map((s) => statementView(ctx, s));
  return {
    ctx,
    writable: storageIsWritable(),
    views,
    totals: statementTotals(views),
    events,
    reconciliation,
    canReadLedger: can(ctx, "ledger.read"),
  };
}

export interface StatementDetail {
  readonly ctx: AuthContext;
  readonly writable: boolean;
  readonly view: StatementView;
  readonly events: readonly LedgerEvent[];
  readonly reconciliation: readonly ReconciliationResult[];
}

export async function loadStatementDetail(
  ctx: AuthContext,
  statementId: string,
): Promise<StatementDetail | null> {
  const repos = statementsRepositories(ctx);
  const statement: Statement | null = await loadPortalStatement(ctx, repos, statementId);
  if (statement === null) return null;
  const [events, reconciliation] = await Promise.all([
    repos.ledger.listEvents(ctx),
    repos.ledger.listReconciliation(ctx),
  ]);
  return { ctx, writable: storageIsWritable(), view: statementView(ctx, statement), events, reconciliation };
}

export interface ForecastsWorkspace {
  readonly ctx: AuthContext;
  readonly writable: boolean;
  readonly snapshots: readonly ForecastSnapshot[];
  readonly experiments: readonly Experiment[];
  readonly journals: readonly JournalEntry[];
  /**
   * NOTE: a ForecastSnapshot carries no assumptionSetId — the set's name and
   * version live inside the frozen canonical input JSON, and record-addressing
   * ids are excluded from the digest on purpose. These are listed so a surface
   * can show what is available, not so it can join one to a snapshot.
   */
  readonly assumptionSets: readonly AssumptionSet[];
}

export async function loadForecastsWorkspace(ctx: AuthContext): Promise<ForecastsWorkspace> {
  const repos = statementsRepositories(ctx);
  const [snapshots, experiments, journals, assumptionSets] = await Promise.all([
    repos.forecasts.listSnapshots(ctx),
    repos.forecasts.listExperiments(ctx),
    repos.ledger.listJournals(ctx),
    repos.forecasts.listAssumptionSets(ctx),
  ]);
  return { ctx, writable: storageIsWritable(), snapshots, experiments, journals, assumptionSets };
}

export interface PortalWorkspace {
  readonly ctx: AuthContext;
  readonly writable: boolean;
  readonly portal: PortalView;
  readonly views: readonly StatementView[];
}

export async function loadPortalWorkspace(ctx: AuthContext): Promise<PortalWorkspace> {
  const repos = statementsRepositories(ctx);
  const portal = await loadPortalView(ctx, repos);
  return {
    ctx,
    writable: storageIsWritable(),
    portal,
    views: portal.statements.map((s) => statementView(ctx, s)),
  };
}
