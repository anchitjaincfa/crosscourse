"use client";

/**
 * The readiness table.
 *
 * A client component because `DataTable`'s columns carry render functions,
 * which cannot cross the server/client boundary. It receives plain serializable
 * rows and builds the columns here.
 *
 * Blocked editions are visually dominant and sort first: the blocked edition is
 * the only one an operator can act on, and the "reason" column names the cell
 * responsible rather than making them open the record to find out.
 */
import Link from "next/link";
import { Badge, DataTable, Pill, type Column } from "@/components/ui";
import type { RightsOverviewRow } from "@/composition/rights";
import { ReadinessMark } from "./ReadinessMark";

const STATE_RANK: Record<RightsOverviewRow["readiness"]["state"], number> = {
  blocked: 0,
  not_assessed: 1,
  ready: 2,
};

export function RightsOverviewTable({ rows }: { readonly rows: readonly RightsOverviewRow[] }) {
  const columns: readonly Column<RightsOverviewRow>[] = [
    {
      key: "edition",
      header: "Edition",
      sortValue: (row) => row.title,
      render: (row) => (
        <div className="min-w-0">
          <Link href={row.href} className="font-medium text-accent hover:underline">
            {row.title}
          </Link>
          <p className="text-[11px] text-ink-soft">
            {row.courseTitle} · {row.instructor}
          </p>
        </div>
      ),
    },
    {
      key: "market",
      header: "Locale / territory",
      headerNote: "The territory the licence must cover, from the market row.",
      sortValue: (row) => row.territory,
      render: (row) => (
        <div className="min-w-0">
          <span>{row.localeName}</span>
          <p className="font-mono text-[11px] text-ink-soft">
            {row.locale} · {row.territory}
          </p>
        </div>
      ),
    },
    {
      key: "tier",
      header: "Tier",
      headerNote: "The tier is what determines which rights are required.",
      sortValue: (row) => row.tierLabel,
      render: (row) => (
        <div className="min-w-0">
          <Badge tone="accent">{row.tierLabel}</Badge>
          <p className="mt-0.5 text-[11px] text-ink-soft">{row.channelLabel}</p>
        </div>
      ),
    },
    {
      key: "stage",
      header: "Stage",
      sortValue: (row) => row.stage,
      render: (row) => (
        <div className="min-w-0">
          <span className="capitalize">{row.stage.replace("_", " ")}</span>
          <p className="text-[11px] text-ink-soft capitalize">
            {row.editionStatus.replace("_", " ")}
          </p>
        </div>
      ),
    },
    {
      key: "readiness",
      header: "Rights readiness",
      sortValue: (row) => STATE_RANK[row.readiness.state],
      render: (row) => (
        <div className="min-w-0">
          <ReadinessMark state={row.readiness.state} />
          <p className="mt-0.5 font-mono text-[11px] text-ink-soft">
            {row.readiness.grantedCount}/{row.readiness.requiredCount} required rights granted
          </p>
        </div>
      ),
    },
    {
      key: "reason",
      header: "Responsible cell",
      headerNote: "Which declaration is missing, and therefore why the gate blocks.",
      render: (row) =>
        row.readiness.state === "blocked" ? (
          <span className="text-[12px]">{row.blockingSummary}</span>
        ) : row.readiness.state === "not_assessed" ? (
          <span className="text-[12px] text-ink-soft">
            Prospect — gates are evaluated at commit only.
          </span>
        ) : (
          <span className="text-[12px] text-ink-soft">—</span>
        ),
    },
    {
      key: "clearance",
      header: "Third-party assets",
      render: (row) => <span className="text-[12px] text-ink-soft">{row.clearanceSummary}</span>,
    },
    {
      key: "flags",
      header: "Flags",
      render: (row) => (
        <div className="flex flex-wrap items-center gap-1">
          {row.readiness.expired > 0 && (
            <Pill tone="bad" title="A declared grant whose term has ended, or declared expired.">
              {row.readiness.expired} expired
            </Pill>
          )}
          {row.readiness.expiringSoon > 0 && (
            <Pill tone="warn" title="A term ending inside the notice window.">
              {row.readiness.expiringSoon} expiring
            </Pill>
          )}
          {row.drift.drifted && (
            <Pill tone="warn" title="The recorded source version differs from the course's.">
              source drift
            </Pill>
          )}
          {row.readiness.expired === 0 && row.readiness.expiringSoon === 0 && !row.drift.drifted && (
            <span className="text-[12px] text-ink-soft">—</span>
          )}
        </div>
      ),
    },
  ];

  return (
    <DataTable
      columns={columns}
      rows={rows}
      rowKey={(row) => row.editionId}
      rowTone={(row) => (row.readiness.state === "blocked" ? "blocked" : "default")}
      caption="Every edition in this workspace, with the rights its production tier requires. Declarations only — no licence is verified here."
      empty="No editions are visible to your role in this workspace."
    />
  );
}
