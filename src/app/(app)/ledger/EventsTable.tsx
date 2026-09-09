"use client";

/**
 * The ledger table.
 *
 * Every figure arrives already computed by `src/composition/ledger`; this file
 * decides only how to display it. Money is formatted through the shared
 * formatter and nothing else.
 */
import Link from "next/link";
import { Badge, DataTable, StatusDot, fmt, type Column } from "@/components/ui";
import type { LedgerRowView } from "@/composition/ledger/ledger-model";
import { STATUS_LABEL, STATUS_TONE } from "@/composition/ledger/reconciliation-model";

const TONE_BY_KIND: Record<string, "neutral" | "accent" | "good" | "warn" | "bad"> = {
  sale_reported: "good",
  refund_reported: "warn",
  chargeback_reported: "warn",
  reserve_held: "neutral",
  reserve_released: "neutral",
  payout_marked: "neutral",
  withholding_declared: "neutral",
};

export function EventsTable({ rows }: { readonly rows: readonly LedgerRowView[] }) {
  const columns: readonly Column<LedgerRowView>[] = [
    {
      key: "occurredAt",
      header: "Occurred",
      sortValue: (row) => row.occurredAt,
      render: (row) => (
        <Link href={`/ledger/events/${row.id}`} className="hover:text-accent hover:underline">
          {fmt.instant(row.occurredAt)}
        </Link>
      ),
    },
    {
      key: "kind",
      header: "Kind",
      sortValue: (row) => row.kindLabel,
      render: (row) => <Badge tone={TONE_BY_KIND[row.kind] ?? "neutral"}>{row.kindLabel}</Badge>,
    },
    {
      key: "edition",
      header: "Edition",
      sortValue: (row) => row.editionLabel,
      render: (row) => <span className="text-ink-soft">{fmt.truncate(row.editionLabel, 34)}</span>,
    },
    {
      key: "gross",
      header: "Reported gross",
      numeric: true,
      headerNote: "The gross the platform reported. Authoritative.",
      sortValue: (row) => (row.gross === undefined ? 0 : Number(row.gross.minor)),
      render: (row) => (row.gross === undefined ? <span className="text-ink-soft">—</span> : fmt.money(row.gross)),
    },
    {
      key: "amount",
      header: "Booked",
      numeric: true,
      headerNote: "What enters the operator's books: the co-producer share, or the reserve movement.",
      sortValue: (row) => Number(row.amount.minor),
      render: (row) => fmt.moneySigned(row.amount),
    },
    {
      key: "status",
      header: "Reconciliation",
      sortValue: (row) => row.status ?? "zz",
      render: (row) =>
        row.status === undefined ? (
          <span className="text-ink-soft">—</span>
        ) : (
          <StatusDot tone={STATUS_TONE[row.status]} label={STATUS_LABEL[row.status]} />
        ),
    },
    {
      key: "keys",
      header: "Transaction key",
      headerNote: "All six parts. transactionId alone is not a key.",
      render: (row) => (
        <span className="font-mono text-[11px] text-ink-soft">
          {fmt.truncate(row.keyStrings[0] ?? "—", 52)}
        </span>
      ),
    },
  ];

  return (
    <DataTable
      columns={columns}
      rows={rows}
      rowKey={(row) => String(row.id)}
      maxHeight="34rem"
      caption="Imported transactions in scope. Reserve movements are reclassifications of cash, not costs."
      empty="No events match this filter."
    />
  );
}
