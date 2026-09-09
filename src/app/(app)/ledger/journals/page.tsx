/**
 * /ledger/journals — the double-entry postings behind the ledger.
 *
 * THE INVARIANT IS PER JOURNAL AND PER CURRENCY. The header states it for every
 * journal in scope — not just the page of journals shown — and the per-currency
 * totals are partitioned, never added together. Summing across currencies is
 * meaningless and there is no FX anywhere in this product.
 */
import { ScopeLabel } from "@/components/ScopeLabel";
import { Badge, Metric, MetricRow, Page, Panel, Toolbar, fmt } from "@/components/ui";
import { getAuthContext } from "@/server/auth/context";
import { KIND_LABEL, loadJournals } from "@/composition/ledger";
import { FilterForm } from "../FilterForm";
import { LedgerTabs } from "../LedgerTabs";
import { NoLedgerAccess } from "../NoLedgerAccess";
import { JournalsPanel, type JournalCardData } from "./JournalsPanel";

type Search = Record<string, string | string[] | undefined>;

const one = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

export default async function JournalsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const ctx = await getAuthContext();
  const editionId = one(params["edition"]);
  const data = await loadJournals(ctx, { ...(editionId === undefined ? {} : { editionId }) });

  const labels = new Map(data.editions.map((e) => [e.id, e.label]));
  const cards: readonly JournalCardData[] = data.views.map((view) => ({
    id: String(view.entry.id),
    sourceEventId: String(view.entry.sourceEventId),
    occurredAt: view.entry.occurredAt,
    narrative: view.entry.narrative,
    editionLabel: labels.get(String(view.entry.editionId)) ?? String(view.entry.editionId),
    kindLabel: view.kind === "unknown" ? "Journal" : KIND_LABEL[view.kind],
    balanced: view.balanced,
    imbalances: view.imbalances.map((i) => ({ currency: i.currency, minor: i.minor })),
    postings: view.entry.postings.map((posting, index) => ({
      index,
      account: posting.account,
      amount: posting.amount,
      ...(posting.partyId === undefined ? {} : { partyId: posting.partyId }),
      ...(posting.memo === undefined ? {} : { memo: posting.memo }),
    })),
  }));

  return (
    <Page
      title="Journals"
      subtitle="The operator's own books. The platform pays the affiliate and the producer directly, so those are not our expenses — they explain how the operator's receipt arose and they live in the settlement quote, not here."
      breadcrumb={[{ label: "Crosscourse" }, { label: "Ledger", href: "/ledger" }, { label: "Journals" }]}
      notice={<ScopeLabel kind="simulated" />}
    >
      <LedgerTabs active="/ledger/journals" />

      {!data.canRead ? (
        <NoLedgerAccess role={ctx.role} />
      ) : (
        <>
          <Panel
            title="Balance invariant"
            note="Asserted across every journal in scope, not only the ones listed below."
          >
            <MetricRow>
              <Metric label="Journals in scope" value={fmt.integer(data.summary.journals)} />
              <Metric
                label="Balanced"
                value={fmt.integer(data.summary.balanced)}
                tone={data.summary.unbalanced === 0 ? "good" : "neutral"}
                sublabel="Debits equal credits, per currency."
              />
              <Metric
                label="Out of balance"
                value={fmt.integer(data.summary.unbalanced)}
                tone={data.summary.unbalanced === 0 ? "neutral" : "bad"}
                sublabel="Must be zero. The database enforces this too."
              />
            </MetricRow>

            <div className="mt-4 flex flex-col gap-2">
              {data.summary.totals.map((total) => (
                <div
                  key={total.currency}
                  className="flex flex-wrap items-baseline justify-between gap-3 border-t border-line pt-2 text-[12px]"
                >
                  <span className="font-semibold">{total.currency}</span>
                  <span className="tabular-nums text-ink-soft">
                    Debits {fmt.money(total.debits)} · Credits {fmt.money(total.credits)}
                  </span>
                  {total.balanced ? (
                    <Badge tone="good">Debits = credits</Badge>
                  ) : (
                    <Badge tone="bad">Does not balance</Badge>
                  )}
                </div>
              ))}
            </div>
          </Panel>

          <Panel
            flush
            title={`Postings (${fmt.integer(data.views.length)} of ${fmt.integer(data.totalJournals)} journals)`}
            note="Newest first. Positive is a debit, negative is a credit."
          >
            <Toolbar>
              <FilterForm
                action="/ledger/journals"
                filters={[
                  {
                    name: "edition",
                    label: "Edition",
                    value: editionId ?? "",
                    anyLabel: "All editions",
                    options: data.editions.map((e) => ({ value: e.id, label: e.label })),
                  },
                ]}
              />
            </Toolbar>
            <JournalsPanel journals={cards} />
          </Panel>
        </>
      )}
    </Page>
  );
}
