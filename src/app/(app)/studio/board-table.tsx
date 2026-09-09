"use client";

/**
 * The board's row-by-row view.
 *
 * `DataTable` is a client component whose columns are functions, so functions
 * cannot be handed to it across the server boundary. This component is therefore
 * the client half: the page computes plain, serializable rows and this file owns
 * the column definitions. It derives nothing — every number arrives decided.
 */
import Link from "next/link";
import type { Money } from "@/contracts";
import { Badge, DataTable, StatusDot, fmt, type Column } from "@/components/ui";

export interface BoardTableRow {
  readonly editionId: string;
  readonly title: string;
  readonly courseTitle: string;
  readonly localeName: string;
  readonly locale: string;
  readonly tierLabel: string;
  readonly channelLabel: string;
  readonly status: string;
  readonly opportunityStage: string;
  readonly currentStageLabel: string;
  readonly currentStageStatus: string;
  readonly ownerName: string;
  readonly doneCount: number;
  readonly stageCount: number;
  readonly blockedCount: number;
  readonly openBreachCount: number;
  readonly worstOverdueDays: number;
  readonly studioHours: number;
  readonly cost: Money;
}

const columns: readonly Column<BoardTableRow>[] = [
  {
    key: "title",
    header: "Edition",
    sortValue: (r) => r.title,
    render: (r) => (
      <div className="min-w-0">
        <Link href={`/studio/${r.editionId}`} className="font-medium hover:text-accent hover:underline">
          {r.title}
        </Link>
        <p className="text-[11px] text-ink-soft">{r.courseTitle}</p>
      </div>
    ),
  },
  {
    key: "locale",
    header: "Locale",
    sortValue: (r) => r.locale,
    render: (r) => (
      <span title={r.locale}>
        {r.localeName}
        <span className="block font-mono text-[11px] text-ink-soft">{r.locale}</span>
      </span>
    ),
  },
  {
    key: "tier",
    header: "Tier × channel",
    headerNote: "Production tier and distribution channel are one coupled decision.",
    sortValue: (r) => r.tierLabel,
    render: (r) => (
      <span>
        {r.tierLabel}
        <span className="block text-[11px] text-ink-soft">{r.channelLabel}</span>
      </span>
    ),
  },
  {
    key: "stage",
    header: "Current stage",
    sortValue: (r) => r.currentStageLabel,
    render: (r) => (
      <span className="flex flex-col gap-0.5">
        <StatusDot
          tone={r.blockedCount > 0 ? "bad" : r.currentStageStatus === "done" ? "good" : "accent"}
          label={r.currentStageLabel}
        />
        <span className="text-[11px] text-ink-soft">
          {r.doneCount} of {r.stageCount} stages done
        </span>
      </span>
    ),
  },
  {
    key: "owner",
    header: "Owner",
    sortValue: (r) => r.ownerName,
    render: (r) => <span>{r.ownerName}</span>,
  },
  {
    key: "sla",
    header: "SLA",
    headerNote: "Stages whose elapsed days exceed their own SLA, as of the studio date.",
    numeric: true,
    sortValue: (r) => r.worstOverdueDays,
    render: (r) =>
      r.openBreachCount === 0 ? (
        <span className="text-ink-soft">on time</span>
      ) : (
        <Badge tone="bad">
          {r.openBreachCount} open · +{fmt.integer(r.worstOverdueDays)}d
        </Badge>
      ),
  },
  {
    key: "hours",
    header: "Studio hours",
    headerNote: "A rationed resource: the allocation board spends the same pool.",
    numeric: true,
    sortValue: (r) => r.studioHours,
    render: (r) => <span>{fmt.hours(r.studioHours)}</span>,
  },
  {
    key: "cost",
    header: "Cost",
    numeric: true,
    sortValue: (r) => Number(r.cost.minor),
    render: (r) => <span>{fmt.money(r.cost)}</span>,
  },
  {
    key: "status",
    header: "Status",
    sortValue: (r) => r.status,
    render: (r) => (
      <span className="flex flex-col items-start gap-1">
        <Badge tone={r.status === "launched" ? "good" : r.status === "paused" ? "warn" : "neutral"}>
          {fmt.humanize(r.status)}
        </Badge>
        {r.opportunityStage !== "committed" && (
          <Badge tone="neutral" title="Gates are evaluated at commit only.">
            {fmt.humanize(r.opportunityStage)}
          </Badge>
        )}
      </span>
    ),
  },
];

export function BoardTable({ rows }: { readonly rows: readonly BoardTableRow[] }) {
  return (
    <DataTable
      columns={columns}
      rows={rows}
      rowKey={(row) => row.editionId}
      rowTone={(row) => (row.blockedCount > 0 ? "blocked" : "default")}
      caption="Every edition this workspace and this role can reach. Studio hours and cost are the sum of the stages actually worked; a stage that has not started carries neither."
      empty="No editions are visible to this role."
    />
  );
}
