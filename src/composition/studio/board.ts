/**
 * The studio board view model.
 *
 * Decision supported: "which edition is stuck, who owns it, and what has it
 * already consumed". Studio hours are one of the two constrained resources the
 * allocation board rations, so the committed total is a headline figure here
 * rather than a detail on a card.
 *
 * Ordering, SLA arithmetic and the hours/cost rollups all come from
 * `src/engine/gates/pipeline`. This module composes; it does not re-derive.
 * Cost is summed as bigint minor units by the engine and only ever formatted at
 * the very edge.
 */
import {
  CHANNEL_LABEL,
  TIER_LABEL,
  type Channel,
  type Course,
  type Edition,
  type EditionStatus,
  type ISOInstant,
  type LocaleMarket,
  type Money,
  type Opportunity,
  type OpportunityStage,
  type PipelineStage,
  type ProductionTier,
  type StageKind,
} from "@/contracts";
import { isoInstant, money, toMinor } from "@/contracts";
import {
  blockedStages,
  nextActionableStage,
  orderStages,
  slaBreaches,
  totalCost,
  totalStudioHours,
  type SlaBreach,
} from "@/engine/gates/pipeline";

/**
 * The instant every studio surface is evaluated at.
 *
 * Deliberately a CONSTANT, not `new Date()`. The corpus is a fixture dated
 * 2026-09-08; pinning the evaluation instant to it means a prerender, a test and
 * a page view all produce the same SLA arithmetic. A wall clock would make the
 * board's breach counts drift every day against data that never moves.
 */
export const STUDIO_AS_OF: ISOInstant = isoInstant("2026-09-08T00:00:00.000Z");

/** Everything one edition contributes to the board. */
export interface StudioBoardRow {
  readonly editionId: string;
  readonly title: string;
  readonly courseTitle: string;
  readonly locale: string;
  readonly localeName: string;
  readonly tier: ProductionTier;
  readonly tierLabel: string;
  readonly channel: Channel;
  readonly channelLabel: string;
  readonly status: EditionStatus;
  readonly opportunityStage: OpportunityStage;
  readonly ownerName: string;
  readonly doneCount: number;
  readonly stageCount: number;
  readonly blocked: readonly PipelineStage[];
  readonly nextActionable: PipelineStage | undefined;
  /** The one stage that answers "where is this edition right now". */
  readonly currentStage: PipelineStage | undefined;
  /** `currentStage` with the edition named on its face, for the Kanban card. */
  readonly card: PipelineStage | undefined;
  readonly studioHours: number;
  readonly cost: Money;
  readonly breaches: readonly SlaBreach[];
  readonly openBreaches: readonly SlaBreach[];
  readonly worstOverdueDays: number;
}

export interface BoardEditionInput {
  readonly edition: Edition;
  readonly opportunity: Opportunity;
  readonly course: Course | undefined;
  readonly market: LocaleMarket | undefined;
  readonly stages: readonly PipelineStage[];
}

/**
 * The stage that represents an edition on the board: the first blocked stage if
 * there is one, otherwise the earliest stage anyone can actually work on,
 * otherwise the last stage in canonical order (an edition with nothing left).
 */
export function representativeStage(
  stages: readonly PipelineStage[],
): PipelineStage | undefined {
  const blocked = blockedStages(stages);
  if (blocked.length > 0) return blocked[0];
  const next = nextActionableStage(stages);
  if (next !== undefined) return next;
  const ordered = orderStages(stages);
  return ordered[ordered.length - 1];
}

/**
 * The Kanban renders a `PipelineStage`, and a `StageCard` shows the stage but
 * not the edition. The board is per edition, so the edition is written into the
 * card's note — a view-model concern, kept in one place so no page invents a
 * second convention.
 */
function cardFor(stage: PipelineStage | undefined, title: string): PipelineStage | undefined {
  if (stage === undefined) return undefined;
  const note = stage.note === undefined ? title : `${title} — ${stage.note}`;
  return { ...stage, note };
}

export function buildBoardRow(
  input: BoardEditionInput,
  asOf: ISOInstant = STUDIO_AS_OF,
): StudioBoardRow {
  const stages = orderStages(input.stages);
  const blocked = blockedStages(stages);
  const next = nextActionableStage(stages);
  const current = representativeStage(stages);
  const breaches = slaBreaches(stages, asOf);
  const openBreaches = breaches.filter((b) => b.open);
  const worst = breaches.reduce((acc, b) => (b.overdueDays > acc ? b.overdueDays : acc), 0);
  const owner = stages.find((s) => s.ownerName !== undefined)?.ownerName ?? "unassigned";

  return {
    editionId: input.edition.id,
    title: input.opportunity.title,
    courseTitle: input.course?.title ?? input.edition.id,
    locale: input.opportunity.locale,
    localeName: input.market?.displayName ?? input.opportunity.locale,
    tier: input.edition.tier,
    tierLabel: TIER_LABEL[input.edition.tier],
    channel: input.edition.channel,
    channelLabel: CHANNEL_LABEL[input.edition.channel],
    status: input.edition.status,
    opportunityStage: input.opportunity.stage,
    ownerName: owner,
    doneCount: stages.filter((s) => s.status === "done").length,
    stageCount: stages.length,
    blocked,
    nextActionable: next,
    currentStage: current,
    card: cardFor(current, input.opportunity.title),
    studioHours: totalStudioHours(stages),
    cost: totalCost(stages),
    breaches,
    openBreaches,
    worstOverdueDays: worst,
  };
}

export interface StudioBoardTotals {
  readonly editions: number;
  readonly committedEditions: number;
  readonly blockedEditions: number;
  /** Studio hours committed across every stage on the board. A rationed resource. */
  readonly studioHours: number;
  readonly cost: Money;
  readonly openBreachCount: number;
  readonly breachedEditionCount: number;
}

export function summariseBoard(rows: readonly StudioBoardRow[]): StudioBoardTotals {
  let costMinor = 0n;
  let hours = 0;
  let openBreaches = 0;
  for (const row of rows) {
    costMinor += toMinor(row.cost);
    hours += row.studioHours;
    openBreaches += row.openBreaches.length;
  }
  return {
    editions: rows.length,
    committedEditions: rows.filter((r) => r.opportunityStage === "committed").length,
    blockedEditions: rows.filter((r) => r.blocked.length > 0).length,
    studioHours: hours,
    cost: money(costMinor),
    openBreachCount: openBreaches,
    breachedEditionCount: rows.filter((r) => r.openBreaches.length > 0).length,
  };
}

/** Board order: blocked first, then longest overdue, then earliest stage. */
export function sortBoardRows(
  rows: readonly StudioBoardRow[],
  stageOrder: (kind: StageKind) => number,
): readonly StudioBoardRow[] {
  return [...rows].sort((a, b) => {
    const aBlocked = a.blocked.length > 0 ? 0 : 1;
    const bBlocked = b.blocked.length > 0 ? 0 : 1;
    if (aBlocked !== bBlocked) return aBlocked - bBlocked;
    if (a.worstOverdueDays !== b.worstOverdueDays) return b.worstOverdueDays - a.worstOverdueDays;
    const aStage = a.currentStage === undefined ? Number.MAX_SAFE_INTEGER : stageOrder(a.currentStage.kind);
    const bStage = b.currentStage === undefined ? Number.MAX_SAFE_INTEGER : stageOrder(b.currentStage.kind);
    return aStage - bStage;
  });
}
