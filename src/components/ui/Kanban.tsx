/**
 * The production board, one column per pipeline stage.
 *
 * Decision supported: "where is this edition stuck, and who owns it". The
 * columns are the frozen PIPELINE_STAGES from the contracts, in order — a board
 * whose columns drift from the stage enum is a board that quietly stops
 * matching the data.
 */
import { PIPELINE_STAGES, STAGE_LABEL, type PipelineStage, type StageKind, type StageStatus } from "@/contracts";
import { Badge, StatusDot, type Tone } from "./Primitives";
import { hours, money as fmtMoney, date } from "./format";

const STATUS_TONE: Record<StageStatus, Tone> = {
  not_started: "neutral",
  in_progress: "accent",
  blocked: "bad",
  done: "good",
};

const STATUS_LABEL: Record<StageStatus, string> = {
  not_started: "Not started",
  in_progress: "In progress",
  blocked: "Blocked",
  done: "Done",
};

export interface KanbanProps {
  readonly stages: readonly PipelineStage[];
  /** Restrict to a subset of columns, e.g. for a subtitles-only edition. */
  readonly columns?: readonly StageKind[];
}

export function Kanban({ stages, columns = PIPELINE_STAGES }: KanbanProps) {
  const grouped = new Map<StageKind, PipelineStage[]>();
  for (const kind of columns) grouped.set(kind, []);
  for (const stage of stages) {
    const bucket = grouped.get(stage.kind);
    if (bucket !== undefined) bucket.push(stage);
  }

  return (
    <div className="min-w-0 overflow-x-auto">
      <div className="flex min-w-max gap-3 pb-2">
        {columns.map((kind) => {
          const items = grouped.get(kind) ?? [];
          const blocked = items.filter((s) => s.status === "blocked").length;
          return (
            <section key={kind} className="w-56 shrink-0">
              <header className="flex items-center justify-between gap-2 border-b border-line pb-1">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-ink-soft">
                  {STAGE_LABEL[kind]}
                </h3>
                {blocked > 0 ? (
                  <Badge tone="bad">{blocked} blocked</Badge>
                ) : (
                  <span className="text-[11px] tabular-nums text-ink-soft">{items.length}</span>
                )}
              </header>
              <div className="mt-2 flex flex-col gap-2">
                {items.length === 0 ? (
                  <p className="rounded border border-dashed border-line px-2 py-3 text-[11px] text-ink-soft">
                    Nothing here.
                  </p>
                ) : (
                  items.map((stage) => <StageCard key={stage.id} stage={stage} />)
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

/** One work item. Cost and hours are on the face of the card: production cost
 *  overrun is a named variance cause, so it must be visible while it happens. */
export function StageCard({ stage }: { readonly stage: PipelineStage }) {
  const tone = STATUS_TONE[stage.status];
  return (
    <article
      className={[
        "rounded border px-2.5 py-2",
        stage.status === "blocked" ? "border-bad bg-bad/5" : "border-line bg-panel",
      ].join(" ")}
    >
      <div className="flex items-center justify-between gap-2">
        <StatusDot tone={tone} label={STATUS_LABEL[stage.status]} />
        <span className="text-[11px] tabular-nums text-ink-soft">SLA {stage.slaDays}d</span>
      </div>
      <p className="mt-1 text-[12px] font-medium">{STAGE_LABEL[stage.kind]}</p>
      {stage.ownerName !== undefined && (
        <p className="text-[11px] text-ink-soft">Owner: {stage.ownerName}</p>
      )}
      <p className="mt-1 flex flex-wrap gap-x-3 font-mono text-[11px] tabular-nums text-ink-soft">
        <span>{hours(stage.studioHours)}</span>
        <span>{fmtMoney(stage.cost, { compact: true })}</span>
      </p>
      {stage.completedAt !== undefined && (
        <p className="mt-1 text-[11px] text-ink-soft">Completed {date(stage.completedAt.slice(0, 10))}</p>
      )}
      {stage.note !== undefined && <p className="mt-1 text-[11px] text-ink-soft">{stage.note}</p>}
    </article>
  );
}
