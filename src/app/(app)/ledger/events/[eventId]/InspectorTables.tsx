"use client";

/**
 * The two tables of the settlement inspector.
 *
 * `AttributionTable` is the point of the page: it puts the reported figures
 * beside the quoted lines so a variance reads as a difference between two
 * specific lines. Lines the platform report does not state are labelled
 * "not reported" — they are never diffed against zero, because "not stated" and
 * "stated as nothing" are different facts.
 */
import { Badge, DataTable, fmt, type Column } from "@/components/ui";
import type { Money } from "@/contracts";

export interface AttributionRow {
  readonly key: string;
  readonly label: string;
  readonly quoted?: Money;
  readonly reported?: Money;
  readonly difference?: Money;
  readonly unreported: boolean;
}

export function AttributionTable({ rows }: { readonly rows: readonly AttributionRow[] }) {
  const columns: readonly Column<AttributionRow>[] = [
    { key: "label", header: "Line", render: (row) => row.label },
    {
      key: "reported",
      header: "Reported",
      numeric: true,
      render: (row) =>
        row.reported === undefined ? (
          <Badge title="The platform report does not state this line.">not reported</Badge>
        ) : (
          fmt.money(row.reported)
        ),
    },
    {
      key: "quoted",
      header: "Quoted",
      numeric: true,
      render: (row) =>
        row.quoted === undefined ? <span className="text-ink-soft">—</span> : fmt.money(row.quoted),
    },
    {
      key: "difference",
      header: "Difference",
      numeric: true,
      render: (row) =>
        row.difference === undefined ? (
          <span className="text-ink-soft">—</span>
        ) : (
          <span className={Number(row.difference.minor) === 0 ? "text-ink-soft" : "text-warn"}>
            {fmt.moneySigned(row.difference)}
          </span>
        ),
    },
  ];
  return (
    <DataTable
      columns={columns}
      rows={rows}
      rowKey={(row) => row.key}
      caption="Reported figures beside the quoted lines. A variance is a difference on a named line."
      empty="Nothing to attribute."
    />
  );
}

export interface StoredLineRow {
  readonly key: string;
  readonly kind: string;
  readonly code: string;
  readonly partyId?: string;
  readonly amount: Money;
}

export function StoredLinesTable({ rows }: { readonly rows: readonly StoredLineRow[] }) {
  const columns: readonly Column<StoredLineRow>[] = [
    { key: "kind", header: "Kind", render: (row) => fmt.humanize(row.kind) },
    { key: "code", header: "Code", render: (row) => <span className="font-mono text-[11px]">{row.code}</span> },
    {
      key: "party",
      header: "Party",
      render: (row) =>
        row.partyId === undefined ? (
          <span className="text-ink-soft">—</span>
        ) : (
          <span className="font-mono text-[11px]">{row.partyId}</span>
        ),
    },
    { key: "amount", header: "Amount", numeric: true, render: (row) => fmt.moneySigned(row.amount) },
  ];
  return (
    <DataTable
      columns={columns}
      rows={rows}
      rowKey={(row) => row.key}
      caption="The settlement lines stored for this event, exactly as reported."
      empty="This event carries no settlement lines."
    />
  );
}
