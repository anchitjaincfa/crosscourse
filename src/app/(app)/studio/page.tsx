/**
 * /studio — the production board.
 *
 * Decision supported: "where is every edition stuck, who owns it, and how much
 * of the studio have we already spent". Studio hours are one of the two
 * constrained resources the allocation board rations, so the committed total is
 * a headline here rather than a detail on a card.
 *
 * This page derives nothing. It resolves an AuthContext, asks the composition
 * layer for a view model, and renders it.
 */
import { PIPELINE_STAGES, STAGE_LABEL } from "@/contracts";
import { getAuthContext } from "@/server/auth/context";
import { loadStudioBoard, studioRepositories } from "@/composition/studio";
import { ScopeLabel } from "@/components/ScopeLabel";
import {
  EmptyState,
  Kanban,
  Metric,
  MetricRow,
  Page,
  Panel,
  fmt,
} from "@/components/ui";
import { BoardTable, type BoardTableRow } from "./board-table";

export const dynamic = "force-dynamic";

export default async function StudioBoardPage() {
  const ctx = await getAuthContext();
  const repos = studioRepositories(ctx);
  const board = await loadStudioBoard(ctx, repos);

  const rows: BoardTableRow[] = board.rows.map((row) => ({
    editionId: row.editionId,
    title: row.title,
    courseTitle: row.courseTitle,
    localeName: row.localeName,
    locale: row.locale,
    tierLabel: row.tierLabel,
    channelLabel: row.channelLabel,
    status: row.status,
    opportunityStage: row.opportunityStage,
    currentStageLabel: row.currentStage === undefined ? "—" : STAGE_LABEL[row.currentStage.kind],
    currentStageStatus: row.currentStage?.status ?? "not_started",
    ownerName: row.ownerName,
    doneCount: row.doneCount,
    stageCount: row.stageCount,
    blockedCount: row.blocked.length,
    openBreachCount: row.openBreaches.length,
    worstOverdueDays: row.worstOverdueDays,
    studioHours: row.studioHours,
    cost: row.cost,
  }));

  const totals = board.totals;

  return (
    <Page
      title="Studio"
      subtitle={
        <>
          Production of every localized edition this workspace can reach, one column per pipeline
          stage. An edition sits in the stage that is blocking it, or in the earliest stage anyone
          can still work on.
        </>
      }
      breadcrumb={[{ label: "Studio" }]}
      notice={<ScopeLabel kind="simulated" />}
    >
      <Panel
        title="Committed capacity"
        note={`As of ${fmt.date(board.asOf.slice(0, 10))}. A fixed studio date, so the board does not drift against a fixture that never moves.`}
      >
        <MetricRow>
          <Metric
            label="Editions on the board"
            value={fmt.integer(totals.editions)}
            sublabel={`${fmt.integer(totals.committedEditions)} committed · ${fmt.integer(
              totals.editions - totals.committedEditions,
            )} not yet committed, so not yet gated`}
          />
          <Metric
            label="Studio hours committed"
            value={fmt.hours(totals.studioHours)}
            tone={totals.studioHours > 0 ? "accent" : "neutral"}
            sublabel="One of the two constrained resources the allocation board rations. Hours are counted on stages actually worked, never on stages not started."
          />
          <Metric
            label="Production cost committed"
            value={fmt.money(totals.cost)}
            sublabel="Summed as integer minor units across every worked stage. No floating point touches this figure."
          />
        </MetricRow>
        <div className="mt-4 border-t border-line pt-4">
          <MetricRow>
            <Metric
              label="Editions blocked"
              value={fmt.integer(totals.blockedEditions)}
              tone={totals.blockedEditions > 0 ? "bad" : "good"}
              sublabel="A blocked stage is not work: it is a decision someone else owes."
            />
            <Metric
              label="Open SLA breaches"
              value={fmt.integer(totals.openBreachCount)}
              tone={totals.openBreachCount > 0 ? "warn" : "good"}
              sublabel={`Across ${fmt.integer(totals.breachedEditionCount)} edition(s). A stage breaches when its elapsed days exceed its own SLA; a stage that never started cannot breach.`}
            />
            <Metric
              label="Stages per edition"
              value={fmt.integer(PIPELINE_STAGES.length)}
              sublabel="The frozen pipeline. A board whose columns drift from the stage enum quietly stops matching the data."
            />
          </MetricRow>
        </div>
      </Panel>

      <Panel
        title="Production board"
        note="One card per edition, placed in the stage that currently holds it. The card names the edition, its owner, the hours and cost already spent on that stage, and the stage's SLA."
      >
        {board.cards.length === 0 ? (
          <EmptyState
            title="No editions to show"
            detail="This role can reach no editions in this workspace. That is the audience projection doing its job, not an empty database."
          />
        ) : (
          <Kanban stages={board.cards} />
        )}
      </Panel>

      <Panel
        title="Editions"
        note="Sorted blocked-first, then by the longest overdue stage. Sorting a column is a reading aid; it never changes a ranking key."
        flush
      >
        <BoardTable rows={rows} />
      </Panel>
    </Page>
  );
}
