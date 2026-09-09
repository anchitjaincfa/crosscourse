/**
 * /ledger — every imported transaction.
 *
 * The page computes nothing. It asks `src/composition/ledger` for rows that
 * already carry their label, their booked amount, their six-part key and their
 * reconciliation status, and renders them.
 */
import Link from "next/link";
import { ScopeLabel } from "@/components/ScopeLabel";
import { Metric, MetricRow, Page, Panel, Toolbar, fmt } from "@/components/ui";
import { getAuthContext } from "@/server/auth/context";
import { KIND_LABEL, LEDGER_KINDS, loadLedger, type LedgerFilter, type LedgerKind } from "@/composition/ledger";
import type { ReconciliationStatus } from "@/contracts";
import { EventsTable } from "./EventsTable";
import { FilterForm } from "./FilterForm";
import { LedgerTabs } from "./LedgerTabs";
import { NoLedgerAccess } from "./NoLedgerAccess";

type Search = Record<string, string | string[] | undefined>;

const one = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

const asKind = (value: string | undefined): LedgerKind | undefined =>
  value !== undefined && (LEDGER_KINDS as readonly string[]).includes(value)
    ? (value as LedgerKind)
    : undefined;

const asStatus = (value: string | undefined): ReconciliationStatus | undefined =>
  value === "matched" || value === "variance" || value === "unvalidated" ? value : undefined;

export default async function LedgerPage({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const ctx = await getAuthContext();
  const filter: LedgerFilter = {
    ...(one(params["edition"]) === undefined ? {} : { editionId: one(params["edition"]) }),
    ...(asKind(one(params["kind"])) === undefined ? {} : { kind: asKind(one(params["kind"])) }),
    ...(asStatus(one(params["status"])) === undefined ? {} : { status: asStatus(one(params["status"])) }),
  };
  const data = await loadLedger(ctx, filter);

  return (
    <Page
      title="Ledger"
      subtitle="Every transaction a platform reported, exactly as reported. Amounts here are authoritative; the settlement quote validates them and never replaces them."
      breadcrumb={[{ label: "Crosscourse" }, { label: "Ledger" }]}
      actions={
        <Link
          href="/ledger/import"
          className="rounded border border-accent px-2.5 py-1 text-[12px] font-semibold text-accent hover:bg-accent-soft"
        >
          Import a report
        </Link>
      }
      notice={<ScopeLabel kind="simulated" />}
    >
      <LedgerTabs active="/ledger" />

      {!data.canRead ? (
        <NoLedgerAccess role={ctx.role} />
      ) : (
        <>
          <Panel title="In scope" note="Totals are partitioned by currency. Summing across currencies is meaningless.">
            {data.totals.length === 0 ? (
              <p className="text-[12px] text-ink-soft">No events in scope.</p>
            ) : (
              data.totals.map((total) => (
                <div key={total.currency} className="border-b border-line pb-3 last:border-b-0 last:pb-0">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-soft">
                    {total.currency}
                  </p>
                  <MetricRow>
                    <Metric
                      label="Booked on sales"
                      value={fmt.money(total.sales)}
                      sublabel="Operator co-producer share of reported sales."
                    />
                    <Metric
                      label="Reversed"
                      value={fmt.moneySigned(total.reversals)}
                      sublabel="Refunds and chargebacks, reversing the stored original lines."
                    />
                    <Metric
                      label="Net of reversals"
                      value={fmt.money(total.netTrading)}
                      sublabel="What remains in the operator's books."
                    />
                    <Metric
                      label="Reserve held"
                      value={fmt.money(total.reserveHeld)}
                      sublabel="Cash reclassified as restricted. Not a cost."
                    />
                    <Metric
                      label="Reserve released"
                      value={fmt.money(total.reserveReleased)}
                      sublabel="Restricted cash returned to available. Not income."
                    />
                    <Metric
                      label="Restricted outstanding"
                      value={fmt.money(total.restrictedOutstanding)}
                      sublabel="Held less released, still restricted."
                    />
                  </MetricRow>
                </div>
              ))
            )}
          </Panel>

          <Panel
            flush
            title={`Events (${fmt.integer(data.rows.length)} of ${fmt.integer(data.allRowCount)})`}
            note="Select an occurrence date to open the settlement inspector for that event."
          >
            <Toolbar
              right={
                <span className="text-[11px] text-ink-soft">
                  {data.tally.map((t) => `${t.label} ${fmt.integer(t.count)}`).join(" · ")}
                </span>
              }
            >
              <FilterForm
                action="/ledger"
                filters={[
                  {
                    name: "edition",
                    label: "Edition",
                    value: filter.editionId ?? "",
                    anyLabel: "All editions",
                    options: data.editions.map((e) => ({ value: e.id, label: e.label })),
                  },
                  {
                    name: "kind",
                    label: "Kind",
                    value: filter.kind ?? "",
                    anyLabel: "All kinds",
                    options: LEDGER_KINDS.map((kind) => ({ value: kind, label: KIND_LABEL[kind] })),
                  },
                  {
                    name: "status",
                    label: "Reconciliation",
                    value: filter.status ?? "",
                    anyLabel: "Any outcome",
                    options: [
                      { value: "matched", label: "Matched" },
                      { value: "variance", label: "Variance" },
                      { value: "unvalidated", label: "Accepted, not checked" },
                    ],
                  },
                ]}
              />
            </Toolbar>
            <EventsTable rows={data.rows} />
          </Panel>
        </>
      )}
    </Page>
  );
}
