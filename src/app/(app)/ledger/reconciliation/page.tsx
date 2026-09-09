/**
 * /ledger/reconciliation — reported against quoted.
 *
 * THREE OUTCOMES, ONE OF WHICH IS NEUTRAL. `matched` and `variance` are the
 * comparison. `unvalidated` is the third, and it is not a failure: it means no
 * settlement rule covers the row's dimensions, so there was nothing to compare
 * against. The import still succeeded and the reported amount still stands.
 * The corpus deliberately ships rows that land here, so the path is real.
 *
 * Fail-closed applies to QUOTING. It has never applied to ingestion.
 */
import { ScopeLabel } from "@/components/ScopeLabel";
import { Metric, MetricRow, Page, Panel, Section, StatusDot, Toolbar, fmt } from "@/components/ui";
import type { ReconciliationStatus } from "@/contracts";
import { getAuthContext } from "@/server/auth/context";
import { STATUS_LABEL, STATUS_MEANING, STATUS_TONE, loadReconciliation, reasonText } from "@/composition/ledger";
import { FilterForm } from "../FilterForm";
import { LedgerTabs } from "../LedgerTabs";
import { NoLedgerAccess } from "../NoLedgerAccess";
import { ReconciliationTable, type ReconciliationRow } from "./ReconciliationTable";

type Search = Record<string, string | string[] | undefined>;

const one = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

const asStatus = (value: string | undefined): ReconciliationStatus | undefined =>
  value === "matched" || value === "variance" || value === "unvalidated" ? value : undefined;

export default async function ReconciliationPage({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const ctx = await getAuthContext();
  const editionId = one(params["edition"]);
  const status = asStatus(one(params["status"]));

  const data = await loadReconciliation(ctx, {
    ...(editionId === undefined ? {} : { editionId }),
    ...(status === undefined ? {} : { status }),
  });

  const rows: readonly ReconciliationRow[] = data.rows.map((row) => ({
    eventId: String(row.result.eventId),
    status: row.result.status,
    reasonCode: row.result.reasonCode,
    reasonText: reasonText(row.result.reasonCode),
    ...(row.result.note === undefined ? {} : { note: row.result.note }),
    kindLabel: row.kindLabel,
    editionLabel: row.editionLabel,
    occurredAt: row.occurredAt,
    reportedNet: row.result.reportedNet,
    ...(row.result.quotedNet === undefined ? {} : { quotedNet: row.result.quotedNet }),
    ...(row.result.variance === undefined ? {} : { variance: row.result.variance }),
    ageDays: row.result.ageDays,
  }));

  return (
    <Page
      title="Reconciliation"
      subtitle="What the platform reported, against what our settlement rules would have quoted. The reported amount is authoritative in every one of these rows; the quote is the opinion."
      breadcrumb={[{ label: "Crosscourse" }, { label: "Ledger", href: "/ledger" }, { label: "Reconciliation" }]}
      notice={<ScopeLabel kind="simulated" />}
    >
      <LedgerTabs active="/ledger/reconciliation" />

      {!data.canRead ? (
        <NoLedgerAccess role={ctx.role} />
      ) : (
        <>
          <Panel title="Outcomes" note={`${fmt.integer(data.summary.total)} events in scope.`}>
            <MetricRow>
              {data.summary.groups.map((group) => (
                <Metric
                  key={group.status}
                  label={STATUS_LABEL[group.status]}
                  value={fmt.integer(group.count)}
                  tone={STATUS_TONE[group.status]}
                  delta={{ text: `${group.share} of events in scope`, tone: "neutral" }}
                  sublabel={STATUS_MEANING[group.status]}
                />
              ))}
            </MetricRow>

            <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
              {data.summary.groups.map((group) => (
                <Section
                  key={group.status}
                  heading={`${STATUS_LABEL[group.status]} — reasons and ageing`}
                >
                  <ul className="flex flex-col gap-1 text-[11px] leading-4 text-ink-soft">
                    {group.reasons.length === 0 && <li>None in scope.</li>}
                    {group.reasons.map((reason) => (
                      <li key={reason.code}>
                        <span className="font-mono text-ink">{reason.code}</span>{" "}
                        <span className="tabular-nums">× {fmt.integer(reason.count)}</span>
                        <span className="block">{reason.text}</span>
                      </li>
                    ))}
                  </ul>
                  <ul className="mt-2 flex flex-col gap-0.5 border-t border-line pt-2 text-[11px] text-ink-soft">
                    {group.ageing.map((bucket) => (
                      <li key={bucket.label} className="flex justify-between gap-2 tabular-nums">
                        <span>{bucket.label}</span>
                        <span>{fmt.integer(bucket.count)}</span>
                      </li>
                    ))}
                  </ul>
                  {group.varianceByCurrency.length > 0 && (
                    <p className="mt-2 text-[11px] text-ink-soft">
                      Variance total:{" "}
                      {group.varianceByCurrency
                        .map((v) => `${v.currency} ${fmt.moneySigned(v.amount)}`)
                        .join(" · ")}
                      <span className="block">Totalled per currency. There is no FX in this ledger.</span>
                    </p>
                  )}
                </Section>
              ))}
            </div>
          </Panel>

          <Panel
            flush
            title={`Results (${fmt.integer(data.shown)} of ${fmt.integer(data.matching)})`}
            note="Oldest first. Age is the gap between the transaction occurring and it reaching us."
          >
            <Toolbar
              right={
                <span className="flex items-center gap-3">
                  {data.summary.groups.map((group) => (
                    <StatusDot
                      key={group.status}
                      tone={STATUS_TONE[group.status]}
                      label={`${STATUS_LABEL[group.status]} ${fmt.integer(group.count)}`}
                    />
                  ))}
                </span>
              }
            >
              <FilterForm
                action="/ledger/reconciliation"
                filters={[
                  {
                    name: "edition",
                    label: "Edition",
                    value: editionId ?? "",
                    anyLabel: "All editions",
                    options: data.editions.map((e) => ({ value: e.id, label: e.label })),
                  },
                  {
                    name: "status",
                    label: "Outcome",
                    value: status ?? "",
                    anyLabel: "All outcomes",
                    options: [
                      { value: "matched", label: STATUS_LABEL.matched },
                      { value: "variance", label: STATUS_LABEL.variance },
                      { value: "unvalidated", label: STATUS_LABEL.unvalidated },
                    ],
                  },
                ]}
              />
            </Toolbar>
            <ReconciliationTable rows={rows} />
          </Panel>

          <Panel title="Why a row can be accepted but not checked">
            <p className="max-w-3xl text-[12px] leading-5 text-ink-soft">
              Quoting fails closed: with no rule row on file for a set of dimensions and a date,
              Crosscourse refuses to invent platform behaviour. Ingestion does the opposite, on
              purpose. An imported transaction is a fact that already happened, and our inability to
              price it is our problem, not a reason to drop it. So the row is stored exactly as
              reported and marked <span className="font-semibold">accepted, not checked</span>. The
              oldest unmatched row in scope is {fmt.integer(data.summary.oldestUnreconciledDays)}{" "}
              days old.
            </p>
          </Panel>
        </>
      )}
    </Page>
  );
}
