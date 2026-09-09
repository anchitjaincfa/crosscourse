"use client";

/**
 * The cost breakdown, in the shared `DataTable`.
 *
 * It exists as its own client component for one mechanical reason: `DataTable`
 * is a client component and its `Column.render` values are functions, which a
 * server component cannot hand across the boundary. The columns are therefore
 * declared here, next to the only table that uses them. No figure is computed:
 * the rows arrive fully built from `src/composition/opportunity`.
 */
import { DataTable, fmt, type Column } from "@/components/ui";
// Deep and type-only: the composition barrel reaches `@/server`.
import type { CostLineView } from "@/composition/opportunity/views";

const COLUMNS: readonly Column<CostLineView>[] = [
  {
    key: "label",
    header: "Cost line",
    sortValue: (row) => row.label,
    render: (row) => row.label,
  },
  {
    key: "detail",
    header: "Basis",
    render: (row) => <span className="text-ink-soft">{row.detail}</span>,
  },
  {
    key: "amount",
    header: "Amount",
    numeric: true,
    sortValue: (row) => Number(row.amount.minor),
    render: (row) => fmt.money(row.amount),
  },
];

export function CostTable({ rows }: { readonly rows: readonly CostLineView[] }) {
  return (
    <DataTable
      columns={COLUMNS}
      rows={rows}
      rowKey={(row) => row.code}
      caption="Declared costs for this opportunity. Diligence is incurred whether or not the deal closes and is zero once committed, at which point it is sunk."
    />
  );
}
