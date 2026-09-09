"use client";

/**
 * The reviewer directory table.
 *
 * A DIRECTORY. There is no messaging, no contracting and no invoicing here: an
 * hourly rate and an SLA are declared attributes of a record, not an offer to
 * transact. `DataTable` takes function columns, so this client half owns them
 * and the page hands it plain rows.
 */
import Link from "next/link";
import type { Money } from "@/contracts";
import { Badge, DataTable, Pill, fmt, type Column } from "@/components/ui";

export interface ReviewerTableRow {
  readonly id: string;
  readonly name: string;
  readonly locale: string;
  readonly localeName: string;
  readonly specialisms: readonly string[];
  readonly hourlyRate: Money;
  readonly slaDays: number;
  readonly assignments: readonly { readonly editionId: string; readonly title: string; readonly stageStatus: string }[];
  readonly signedCount: number;
}

const columns: readonly Column<ReviewerTableRow>[] = [
  {
    key: "name",
    header: "Reviewer",
    sortValue: (r) => r.name,
    render: (r) => (
      <span>
        <span className="font-medium">{r.name}</span>
        <span className="block font-mono text-[11px] text-ink-soft">{r.id}</span>
      </span>
    ),
  },
  {
    key: "locale",
    header: "Locale",
    sortValue: (r) => r.locale,
    render: (r) => (
      <span>
        {r.localeName}
        <span className="block font-mono text-[11px] text-ink-soft">{r.locale}</span>
      </span>
    ),
  },
  {
    key: "specialisms",
    header: "Specialisms",
    render: (r) => (
      <span className="flex flex-wrap gap-1">
        {r.specialisms.length === 0 ? (
          <span className="text-ink-soft">none declared</span>
        ) : (
          r.specialisms.map((s) => (
            <Pill key={s} tone="neutral">
              {s}
            </Pill>
          ))
        )}
      </span>
    ),
  },
  {
    key: "rate",
    header: "Hourly rate",
    headerNote: "A declared rate on a record. Crosscourse never transmits funds.",
    numeric: true,
    sortValue: (r) => Number(r.hourlyRate.minor),
    render: (r) => <span>{fmt.money(r.hourlyRate)}</span>,
  },
  {
    key: "sla",
    header: "SLA",
    numeric: true,
    sortValue: (r) => r.slaDays,
    render: (r) => <span>{fmt.integer(r.slaDays)} d</span>,
  },
  {
    key: "assignments",
    header: "Current assignments",
    headerNote: "Editions in this reviewer's locale that this role can reach.",
    sortValue: (r) => r.assignments.length,
    render: (r) =>
      r.assignments.length === 0 ? (
        <span className="text-ink-soft">none</span>
      ) : (
        <ul className="flex flex-col gap-0.5">
          {r.assignments.map((a) => (
            <li key={a.editionId}>
              <Link href={`/studio/${a.editionId}`} className="hover:text-accent hover:underline">
                {a.title}
              </Link>
              <span className="ml-1 text-[11px] text-ink-soft">
                native review: {fmt.humanize(a.stageStatus)}
              </span>
            </li>
          ))}
        </ul>
      ),
  },
  {
    key: "signed",
    header: "Sign-offs on file",
    headerNote: "Recorded named sign-offs. A sign-off is a declaration, not a legal determination.",
    numeric: true,
    sortValue: (r) => r.signedCount,
    render: (r) =>
      r.signedCount === 0 ? (
        <span className="text-ink-soft">—</span>
      ) : (
        <Badge tone="good">{fmt.integer(r.signedCount)}</Badge>
      ),
  },
];

export function ReviewerTable({ rows }: { readonly rows: readonly ReviewerTableRow[] }) {
  return (
    <DataTable
      columns={columns}
      rows={rows}
      rowKey={(row) => row.id}
      caption="Every reviewer this workspace and this role can reach. Assignment is derived from locale, not from a contract: there are no contracts in this product."
      empty="No reviewers are visible to this role."
      initialSort={{ key: "locale", direction: "asc" }}
    />
  );
}
