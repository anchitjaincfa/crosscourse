"use client";

/**
 * The postings, journal by journal.
 *
 * Each journal shows its own balance check, and the check is per currency —
 * the shared `imbalancesOf` decided it in the composition layer, this file only
 * prints the verdict. Debits are positive, credits negative, and the two
 * columns are shown as magnitudes so a reader can see them agree.
 */
import Link from "next/link";
import { Badge, DataTable, fmt, type Column } from "@/components/ui";
import { ACCOUNT_LABEL, negateMoney, type AccountCode, type Money } from "@/contracts";

export interface PostingRow {
  readonly index: number;
  readonly account: AccountCode;
  readonly amount: Money;
  readonly partyId?: string;
  readonly memo?: string;
}

export interface JournalCardData {
  readonly id: string;
  readonly sourceEventId: string;
  readonly occurredAt: string;
  readonly narrative: string;
  readonly editionLabel: string;
  readonly kindLabel: string;
  readonly balanced: boolean;
  readonly imbalances: readonly { readonly currency: string; readonly minor: string }[];
  readonly postings: readonly PostingRow[];
}

const columns: readonly Column<PostingRow>[] = [
  {
    key: "account",
    header: "Account",
    render: (row) => (
      <span>
        {ACCOUNT_LABEL[row.account]}
        {row.partyId !== undefined && (
          <span className="ml-2 font-mono text-[11px] text-ink-soft">{row.partyId}</span>
        )}
        {row.memo !== undefined && (
          <span className="block text-[11px] text-ink-soft">{row.memo}</span>
        )}
      </span>
    ),
  },
  {
    key: "debit",
    header: "Debit",
    numeric: true,
    render: (row) =>
      Number(row.amount.minor) > 0 ? fmt.money(row.amount) : <span className="text-ink-soft">—</span>,
  },
  {
    key: "credit",
    header: "Credit",
    numeric: true,
    render: (row) =>
      Number(row.amount.minor) < 0 ? (
        fmt.money(negateMoney(row.amount))
      ) : (
        <span className="text-ink-soft">—</span>
      ),
  },
  { key: "currency", header: "Currency", render: (row) => row.amount.currency },
];

export function JournalsPanel({ journals }: { readonly journals: readonly JournalCardData[] }) {
  if (journals.length === 0) {
    return <p className="px-3 py-6 text-[12px] text-ink-soft">No journals match this filter.</p>;
  }
  return (
    <div className="flex flex-col divide-y divide-line">
      {journals.map((journal) => (
        <div key={journal.id} className="min-w-0 px-3 py-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2 text-[12px] font-semibold">
                <Badge>{journal.kindLabel}</Badge>
                {journal.narrative}
              </p>
              <p className="mt-0.5 text-[11px] text-ink-soft">
                {fmt.instant(journal.occurredAt)} · {fmt.truncate(journal.editionLabel, 40)} ·{" "}
                <Link
                  href={`/ledger/events/${journal.sourceEventId}`}
                  className="font-mono hover:text-accent hover:underline"
                >
                  {journal.sourceEventId}
                </Link>
              </p>
            </div>
            {journal.balanced ? (
              <Badge tone="good" title="Debits equal credits, in every currency this journal touches.">
                Balanced per currency
              </Badge>
            ) : (
              <Badge tone="bad" title="This journal does not sum to zero.">
                Out of balance:{" "}
                {journal.imbalances.map((i) => `${i.currency} ${i.minor}`).join(", ")}
              </Badge>
            )}
          </div>
          <div className="mt-2">
            <DataTable
              columns={columns}
              rows={journal.postings}
              rowKey={(row) => `${journal.id}#${row.index}`}
              empty="No postings."
            />
          </div>
        </div>
      ))}
    </div>
  );
}
