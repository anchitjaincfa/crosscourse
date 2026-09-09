"use client";

/** The two-pass replay, printed. Pass two must insert nothing. */
import { Badge, DataTable, fmt, type Column } from "@/components/ui";

export interface ReplayRow {
  readonly pass: 1 | 2;
  readonly received: number;
  readonly inserted: number;
  readonly duplicates: number;
  readonly matched: number;
  readonly variance: number;
  readonly unvalidated: number;
}

export function ReplayTable({
  reportLabel,
  passes,
}: {
  readonly reportLabel: string;
  readonly passes: readonly ReplayRow[];
}) {
  const columns: readonly Column<ReplayRow>[] = [
    {
      key: "pass",
      header: "Pass",
      render: (row) => (
        <span className="flex items-center gap-2">
          <span className="font-semibold">{row.pass}</span>
          {row.pass === 2 && row.inserted === 0 && <Badge tone="good">Inserted nothing</Badge>}
        </span>
      ),
    },
    { key: "received", header: "Received", numeric: true, render: (row) => fmt.integer(row.received) },
    { key: "inserted", header: "Inserted", numeric: true, render: (row) => fmt.integer(row.inserted) },
    { key: "duplicates", header: "Duplicates", numeric: true, render: (row) => fmt.integer(row.duplicates) },
    { key: "matched", header: "Matched", numeric: true, render: (row) => fmt.integer(row.matched) },
    { key: "variance", header: "Variance", numeric: true, render: (row) => fmt.integer(row.variance) },
    {
      key: "unvalidated",
      header: "Accepted, not checked",
      numeric: true,
      headerNote: "No rule on file for these dimensions. An expected outcome, never a blocker.",
      render: (row) => fmt.integer(row.unvalidated),
    },
  ];

  return (
    <DataTable
      columns={columns}
      rows={passes}
      rowKey={(row) => String(row.pass)}
      caption={`${reportLabel}, imported twice from an empty ledger.`}
      empty="No report to replay."
    />
  );
}
