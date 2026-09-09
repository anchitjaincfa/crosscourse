/**
 * Statements and payouts.
 *
 * Two sentences govern this whole surface, and both are rendered on it:
 *
 *   1. A statement is assembled ONLY from reconciled transactions, and every
 *      transaction it left out is counted in plain sight. A statement that
 *      quietly omits money is how counterparty trust dies.
 *   2. CROSSCOURSE NEVER TRANSMITS FUNDS. `draft -> approved -> marked_paid`
 *      is a record of decisions, not a payment rail.
 *
 * This page computes nothing. Every figure comes from a view model in
 * `src/composition/statements`, where the arithmetic is bigint and tested.
 */
import Link from "next/link";
import { REFUSAL_REASONS, type ReconciliationStatus } from "@/contracts";
import { ScopeLabel } from "@/components/ScopeLabel";
import { Badge, EmptyState, KeyValue, Metric, MetricRow, Page, Panel, fmt } from "@/components/ui";
import { loadStatementsWorkspace } from "@/composition/statements";
import { getAuthContext } from "@/server/auth/context";
import { StatementsTable } from "./StatementsTable";

export const dynamic = "force-dynamic";

const STATUS_COPY: Readonly<Record<ReconciliationStatus, string>> = {
  matched: "Reported settlement ties out to the quote. Eligible for a statement.",
  variance: "Reported net differs from the quoted net. Held off statements until resolved.",
  unvalidated: "No rule was on file, so nothing was checked. The import was still accepted.",
};

export default async function StatementsPage() {
  const ctx = await getAuthContext();
  const { views, totals, reconciliation, canReadLedger } = await loadStatementsWorkspace(ctx);

  const byStatus = new Map<ReconciliationStatus, number>();
  for (const r of reconciliation) byStatus.set(r.status, (byStatus.get(r.status) ?? 0) + 1);

  return (
    <Page
      title="Statements and payouts"
      subtitle={
        <>
          One statement per counterparty per period, assembled from reconciled transactions only.
          Payout states are record-keeping: <strong>Crosscourse never transmits funds</strong>, and
          nothing on this page moves money.
        </>
      }
      actions={
        <Link
          href="/portal"
          className="rounded border border-line px-2 py-1 text-[12px] font-medium text-ink-soft hover:border-accent hover:text-accent"
        >
          Counterparty portal
        </Link>
      }
      notice={
        <>
          <ScopeLabel kind="tax" />
          {!canReadLedger && (
            <p className="rounded border border-line px-3 py-2 text-[12px] text-ink-soft">
              Your role does not hold <code className="font-mono">ledger.read</code>, so the
              underlying transactions are not fetched for you at all. The statements below are the
              only ledger projection your role can reach — that is the repository refusing, not this
              page hiding.
            </p>
          )}
        </>
      }
    >
      <Panel title="Period totals" note="Across the statements your role may see. Never across parties it may not.">
        <MetricRow>
          <Metric
            label="Net payable"
            value={fmt.money(totals.netPayable)}
            sublabel="Gross earned less refunds reversed less declared withholding, summed over the statements below."
          />
          <Metric
            label="Withholding declared"
            value={fmt.money(totals.withholdingDeclared)}
            sublabel="An operator declaration, not a tax determination. The rate and the arithmetic are shown on each statement."
          />
          <Metric
            label="Excluded, unreconciled"
            value={fmt.integer(totals.excludedUnreconciledCount)}
            tone={totals.excludedUnreconciledCount > 0 ? "warn" : "neutral"}
            sublabel="Transactions inside these periods that did not tie out, and so are not on any statement. Counted here so the omission is never silent."
          />
        </MetricRow>
        <div className="mt-3 max-w-xl">
          <KeyValue
            rows={[
              { label: "Statements", value: fmt.integer(totals.count) },
              { label: "Gross earned", value: fmt.money(totals.grossEarned) },
              { label: "Refunds reversed", value: fmt.money(totals.refundsReversed) },
              {
                label: "Statements that do not tie out",
                value:
                  totals.untiedCount === 0 ? (
                    "0"
                  ) : (
                    <Badge tone="bad">{fmt.integer(totals.untiedCount)}</Badge>
                  ),
                note: "Recomputed here: lines must sum to net, and net must equal basis less withholding.",
              },
            ]}
          />
        </div>
      </Panel>

      <Panel title="Counterparty statements" flush>
        {views.length === 0 ? (
          <div className="p-3">
            <EmptyState
              title="No statements are visible to your role in this workspace."
              detail="Statements are tenant- and party-scoped in the repository layer. An empty list here means the scoped query reached no rows, not that a control was hidden."
            />
          </div>
        ) : (
          <StatementsTable views={views} />
        )}
      </Panel>

      {canReadLedger && (
        <Panel
          title="Reconciliation coverage"
          note="Which transactions are eligible for a statement at all. Operator projection."
        >
          {reconciliation.length === 0 ? (
            <EmptyState
              title="No reconciliation results in this workspace."
              detail="Imports produce a reconciliation result alongside every event. With none on file, nothing in the ledger is eligible for a statement yet."
            />
          ) : (
            <div className="max-w-2xl">
              <KeyValue
                rows={(["matched", "variance", "unvalidated"] as const).map((status) => ({
                  label: fmt.humanize(status),
                  value: fmt.integer(byStatus.get(status) ?? 0),
                  note: STATUS_COPY[status],
                }))}
              />
              <p className="mt-3 text-[11px] leading-4 text-ink-soft">
                An <code className="font-mono">unvalidated</code> result never blocks an import —
                imported amounts are authoritative and a missing rule is a result, not an error. It
                does keep the transaction off a payable statement, because &ldquo;we recorded
                it&rdquo; is not &ldquo;we checked it&rdquo;.
              </p>
            </div>
          )}
        </Panel>
      )}

      <Panel title="What this surface will and will not do">
        <ul className="flex list-disc flex-col gap-1.5 pl-4 text-[12px] leading-5 text-ink-soft">
          <li>
            <strong className="text-ink">It never transmits funds.</strong> A payout has three
            record-keeping states — draft, approved, marked paid — and approving one records a
            decision an operator made somewhere else.
          </li>
          <li>
            <strong className="text-ink">It makes no tax determination.</strong> Withholding is a
            rate the operator declares, applied to a declared basis, with the multiplication shown.
          </li>
          <li>
            <strong className="text-ink">It excludes rather than estimates.</strong> A transaction
            that did not tie out is left off and counted, never approximated onto the statement.
          </li>
          <li>
            Approving a payout requires the <code className="font-mono">payout.approve</code>{" "}
            capability. A role without it is shown a refusal, not an absent button —{" "}
            {REFUSAL_REASONS.NOT_AUTHORIZED}
          </li>
        </ul>
      </Panel>
    </Page>
  );
}
