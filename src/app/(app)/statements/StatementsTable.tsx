"use client";

/**
 * The statement list, as a sortable table.
 *
 * `DataTable` is a client component whose columns are render functions, so the
 * column definitions live here rather than in the page. The page stays a server
 * component that reads view models and hands this one PLAIN DATA — no
 * functions, no repositories, and no money arithmetic: every figure below was
 * computed in `src/composition/statements`.
 */
import Link from "next/link";
import { Badge, DataTable, StatusDot, fmt, type Column } from "@/components/ui";
// Deep imports, not the barrel: the barrel re-exports the repository loaders,
// which would pull `node:crypto` and the Supabase client into this bundle.
import { PAYOUT_STATE_LABEL } from "@/composition/statements/payouts";
import type { StatementView } from "@/composition/statements/statement-view";

const STATE_TONE = {
  draft: "neutral",
  approved: "accent",
  marked_paid: "good",
} as const;

export function StatementsTable({ views }: { readonly views: readonly StatementView[] }) {
  const columns: readonly Column<StatementView>[] = [
    {
      key: "party",
      header: "Counterparty",
      sortValue: (v) => v.statement.partyName,
      render: (v) => (
        <Link href={`/statements/${v.statement.id}`} className="font-medium text-accent hover:underline">
          {v.statement.partyName}
        </Link>
      ),
    },
    {
      key: "period",
      header: "Period",
      sortValue: (v) => v.statement.periodFrom,
      render: (v) => (
        <span className="text-ink-soft">
          {fmt.dateRange(v.statement.periodFrom.slice(0, 10), v.statement.periodTo.slice(0, 10))}
        </span>
      ),
    },
    {
      key: "gross",
      header: "Gross earned",
      numeric: true,
      headerNote: "Reconciled sales only.",
      sortValue: (v) => BigInt(v.statement.grossEarned.minor),
      render: (v) => fmt.money(v.statement.grossEarned),
    },
    {
      key: "refunds",
      header: "Refunds reversed",
      numeric: true,
      sortValue: (v) => BigInt(v.statement.refundsReversed.minor),
      render: (v) => fmt.money(v.statement.refundsReversed),
    },
    {
      key: "withholding",
      header: "Withholding declared",
      numeric: true,
      headerNote: "Operator-declared rate. Crosscourse makes no tax determination.",
      sortValue: (v) => BigInt(v.statement.withholdingDeclared.minor),
      render: (v) => (
        <span>
          {fmt.money(v.statement.withholdingDeclared)}
          {v.impliedRatePpm !== null && v.impliedRatePpm > 0 && (
            <span className="block text-[11px] text-ink-soft">
              {fmt.percentFromPpm(v.impliedRatePpm)} of basis
            </span>
          )}
        </span>
      ),
    },
    {
      key: "net",
      header: "Net payable",
      numeric: true,
      sortValue: (v) => BigInt(v.statement.netPayable.minor),
      render: (v) => <span className="font-semibold">{fmt.money(v.statement.netPayable)}</span>,
    },
    {
      key: "excluded",
      header: "Excluded (unreconciled)",
      numeric: true,
      headerNote: "Transactions in the period that did not tie out and are therefore not on the statement.",
      sortValue: (v) => v.statement.excludedUnreconciledCount,
      render: (v) =>
        v.statement.excludedUnreconciledCount === 0 ? (
          <span className="text-ink-soft">0</span>
        ) : (
          <Badge tone="warn" title="Money in this period is not on this statement.">
            {fmt.integer(v.statement.excludedUnreconciledCount)} excluded
          </Badge>
        ),
    },
    {
      key: "payout",
      header: "Payout state",
      sortValue: (v) => v.statement.payoutState,
      render: (v) => (
        <StatusDot
          tone={STATE_TONE[v.statement.payoutState]}
          label={PAYOUT_STATE_LABEL[v.statement.payoutState]}
        />
      ),
    },
    {
      key: "ties",
      header: "Ties out",
      render: (v) =>
        v.netPayableTiesOut && v.linesTieOut ? (
          <StatusDot tone="good" label="Checked" />
        ) : (
          <StatusDot tone="bad" label="Does not tie out" />
        ),
    },
  ];

  return (
    <DataTable
      columns={columns}
      rows={views}
      rowKey={(v) => String(v.statement.id)}
      initialSort={{ key: "net", direction: "desc" }}
      rowTone={(v) => (v.netPayableTiesOut && v.linesTieOut ? "default" : "blocked")}
      caption="One row per counterparty per period. Assembled from reconciled transactions only; the excluded column counts what was left off and why."
      empty="No statements are visible to your role in this workspace."
    />
  );
}
