"use client";

/**
 * Reported against quoted, one row per event.
 *
 * `unvalidated` gets the neutral tone and the words "accepted, not checked". It
 * is not an error state and must never be styled as one: it is what a missing
 * platform rule produces, and the import it describes succeeded.
 */
import Link from "next/link";
import { DataTable, StatusDot, fmt, type Column } from "@/components/ui";
import type { Money, ReconciliationStatus } from "@/contracts";
import { STATUS_LABEL, STATUS_TONE } from "@/composition/ledger/reconciliation-model";

export interface ReconciliationRow {
  readonly eventId: string;
  readonly status: ReconciliationStatus;
  readonly reasonCode: string;
  readonly reasonText: string;
  readonly note?: string;
  readonly kindLabel: string;
  readonly editionLabel: string;
  readonly occurredAt: string;
  readonly reportedNet: Money;
  readonly quotedNet?: Money;
  readonly variance?: Money;
  readonly ageDays: number;
}

export function ReconciliationTable({ rows }: { readonly rows: readonly ReconciliationRow[] }) {
  const columns: readonly Column<ReconciliationRow>[] = [
    {
      key: "status",
      header: "Outcome",
      sortValue: (row) => row.status,
      render: (row) => (
        <span className="flex flex-col gap-0.5">
          <StatusDot tone={STATUS_TONE[row.status]} label={STATUS_LABEL[row.status]} />
          <span className="font-mono text-[10px] text-ink-soft">{row.reasonCode}</span>
        </span>
      ),
    },
    {
      key: "event",
      header: "Event",
      sortValue: (row) => row.occurredAt,
      render: (row) => (
        <span className="flex flex-col gap-0.5">
          <Link href={`/ledger/events/${row.eventId}`} className="hover:text-accent hover:underline">
            {row.kindLabel} · {fmt.instant(row.occurredAt)}
          </Link>
          <span className="text-[11px] text-ink-soft">{fmt.truncate(row.editionLabel, 36)}</span>
        </span>
      ),
    },
    {
      key: "reported",
      header: "Reported",
      numeric: true,
      headerNote: "What the platform reported. Authoritative.",
      sortValue: (row) => Number(row.reportedNet.minor),
      render: (row) => fmt.money(row.reportedNet),
    },
    {
      key: "quoted",
      header: "Quoted",
      numeric: true,
      headerNote: "What our rules say it should have been. An opinion, not a correction.",
      sortValue: (row) => (row.quotedNet === undefined ? null : Number(row.quotedNet.minor)),
      render: (row) =>
        row.quotedNet === undefined ? (
          <span className="text-ink-soft" title="No rule on file, so nothing was quoted.">
            not quoted
          </span>
        ) : (
          fmt.money(row.quotedNet)
        ),
    },
    {
      key: "variance",
      header: "Variance",
      numeric: true,
      sortValue: (row) => (row.variance === undefined ? null : Number(row.variance.minor)),
      render: (row) =>
        row.variance === undefined ? (
          <span className="text-ink-soft">—</span>
        ) : (
          <span className={Number(row.variance.minor) === 0 ? "text-ink-soft" : "text-warn"}>
            {fmt.moneySigned(row.variance)}
          </span>
        ),
    },
    {
      key: "age",
      header: "Age",
      numeric: true,
      headerNote: "Days from the transaction occurring to it being imported.",
      sortValue: (row) => row.ageDays,
      render: (row) => `${fmt.integer(row.ageDays)} d`,
    },
    {
      key: "reason",
      header: "Reason",
      render: (row) => (
        <span className="block max-w-md text-[11px] leading-4 text-ink-soft">
          {row.note ?? row.reasonText}
        </span>
      ),
    },
  ];

  return (
    <DataTable
      columns={columns}
      rows={rows}
      rowKey={(row) => row.eventId}
      maxHeight="34rem"
      initialSort={{ key: "age", direction: "desc" }}
      caption="Reported amounts against our quote. The reported amount always stands: it is authoritative and the quote validates it."
      empty="No reconciliation results match this filter."
    />
  );
}
