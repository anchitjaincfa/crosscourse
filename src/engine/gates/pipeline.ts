/**
 * Crosscourse — production pipeline helpers over PIPELINE_STAGES.
 *
 * Ordering, rollups and SLA arithmetic for the studio board, plus the one
 * decision that matters: LAUNCH IS REFUSED while any feasibility gate is blocked
 * or any quality check is `fail` or `pending`. `pending` counts because the
 * native-reviewer sign-off is the real quality bar and an unsigned edition is
 * not a passing edition — it is an unreviewed one.
 *
 * Money here is bigint minor units inside the function and a `Money` decimal
 * string at the boundary. Studio hours are plain numbers: they are hours, not
 * money.
 */
import {
  PIPELINE_STAGES,
  REFUSAL_REASONS,
  REPORTING_CURRENCY,
  money,
  toMinor,
  type GateReport,
  type ISOInstant,
  type Money,
  type PipelineStage,
  type QualityCheckResult,
  type RefusalReasonCode,
  type StageKind,
} from "@/contracts";

/* -------------------------------------------------------------- ordering */

const STAGE_INDEX: ReadonlyMap<StageKind, number> = new Map(
  PIPELINE_STAGES.map((s, i) => [s, i] as const),
);

/** Position of a stage in the canonical order. */
export function stageIndex(kind: StageKind): number {
  const i = STAGE_INDEX.get(kind);
  if (i === undefined) throw new Error(`invariant violated: unknown pipeline stage ${kind}`);
  return i;
}

export const compareStages = (a: PipelineStage, b: PipelineStage): number =>
  stageIndex(a.kind) - stageIndex(b.kind);

/** Canonical order, regardless of the order the caller stored them in. */
export const orderStages = (stages: readonly PipelineStage[]): readonly PipelineStage[] =>
  [...stages].sort(compareStages);

/**
 * The earliest stage someone can actually work on: not done, and not blocked.
 * A blocked stage is skipped rather than returned — the board should point at
 * work, and unblocking is tracked by `blockedStages`.
 */
export function nextActionableStage(
  stages: readonly PipelineStage[],
): PipelineStage | undefined {
  return orderStages(stages).find(
    (s) => s.status === "not_started" || s.status === "in_progress",
  );
}

export const blockedStages = (stages: readonly PipelineStage[]): readonly PipelineStage[] =>
  orderStages(stages).filter((s) => s.status === "blocked");

export const hasBlockedStage = (stages: readonly PipelineStage[]): boolean =>
  stages.some((s) => s.status === "blocked");

/* -------------------------------------------------------------- rollups */

export const totalStudioHours = (stages: readonly PipelineStage[]): number =>
  stages.reduce((acc, s) => acc + s.studioHours, 0);

/**
 * Cost rollup. Summed as bigint minor units; a mixed-currency board is a bug,
 * not something to silently convert, so it throws.
 */
export function totalCost(
  stages: readonly PipelineStage[],
  currency: string = REPORTING_CURRENCY,
): Money {
  let total = 0n;
  for (const s of stages) {
    if (s.cost.currency !== currency) {
      throw new TypeError(`currency mismatch in pipeline cost: ${s.cost.currency} vs ${currency}`);
    }
    total += toMinor(s.cost);
  }
  return money(total, currency);
}

/** Hours and cost, per stage kind, in canonical stage order. */
export function rollupByStage(
  stages: readonly PipelineStage[],
  currency: string = REPORTING_CURRENCY,
): readonly { readonly kind: StageKind; readonly studioHours: number; readonly cost: Money }[] {
  return PIPELINE_STAGES.map((kind) => {
    const matching = stages.filter((s) => s.kind === kind);
    return {
      kind,
      studioHours: totalStudioHours(matching),
      cost: totalCost(matching, currency),
    };
  }).filter((r) => r.studioHours > 0 || toMinor(r.cost) !== 0n);
}

/* ------------------------------------------------------------------ SLA */

const MS_PER_DAY = 86_400_000;

/** Whole days elapsed between two instants. */
export function daysBetween(from: string, to: string): number {
  const a = Date.parse(from);
  const b = Date.parse(to);
  if (Number.isNaN(a) || Number.isNaN(b)) {
    throw new TypeError(`invariant violated: unparseable instant in SLA arithmetic (${from} -> ${to})`);
  }
  return Math.floor((b - a) / MS_PER_DAY);
}

export interface SlaBreach {
  readonly stageId: string;
  readonly kind: StageKind;
  readonly slaDays: number;
  readonly elapsedDays: number;
  readonly overdueDays: number;
  readonly open: boolean;
}

/**
 * A stage breaches when the days from `startedAt` to its completion — or to
 * `asOf` while it is still open — exceed its SLA. A stage that never started
 * cannot breach; it is simply not started.
 */
export function slaBreaches(
  stages: readonly PipelineStage[],
  asOf: ISOInstant,
): readonly SlaBreach[] {
  const out: SlaBreach[] = [];
  for (const s of orderStages(stages)) {
    if (s.startedAt === undefined) continue;
    const end = s.completedAt ?? asOf;
    const elapsed = daysBetween(s.startedAt, end);
    if (elapsed > s.slaDays) {
      out.push({
        stageId: s.id,
        kind: s.kind,
        slaDays: s.slaDays,
        elapsedDays: elapsed,
        overdueDays: elapsed - s.slaDays,
        open: s.completedAt === undefined,
      });
    }
  }
  return out;
}

/* ------------------------------------------------------ launch readiness */

export interface LaunchReadiness {
  readonly ready: boolean;
  /** Present only when launch is refused. Always a contract refusal code. */
  readonly reasonCode?: RefusalReasonCode;
  readonly reason?: string;
  /** Human-readable blockers, gates first, then quality checks. */
  readonly blockers: readonly string[];
}

/**
 * Refuses launch while ANY gate is blocked or ANY quality check is `fail` or
 * `pending`. It also refuses when the gates were never evaluated: an edition
 * whose opportunity is not committed has not cleared feasibility, and "not
 * assessed" is not "passed".
 */
export function launchReadiness(args: {
  readonly gates: GateReport & { readonly evaluated?: boolean };
  readonly quality: readonly QualityCheckResult[];
}): LaunchReadiness {
  const blockers: string[] = [];

  if (args.gates.evaluated === false) {
    blockers.push("Feasibility gates have not been evaluated (opportunity is not committed).");
  }
  for (const g of args.gates.results) {
    if (g.status === "blocked") blockers.push(`Gate ${g.gate}: ${g.reasonCode} — ${g.reason}`);
  }
  for (const q of args.quality) {
    if (q.status === "fail" || q.status === "pending") {
      blockers.push(`Quality ${q.kind}: ${q.status} — ${q.detail}`);
    }
  }

  if (blockers.length === 0) return { ready: true, blockers: [] };
  return {
    ready: false,
    reasonCode: "GATE_BLOCKED",
    reason: REFUSAL_REASONS.GATE_BLOCKED,
    blockers,
  };
}
