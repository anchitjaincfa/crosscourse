/**
 * One counterparty statement, printable.
 *
 * Everything a counterparty needs in order to CHECK the figure rather than
 * accept it: the line detail by account, the withholding basis and the
 * multiplication that produced the deduction, the recomputed net, and — first,
 * not in a footnote — the count of transactions in the period that did not tie
 * out and are therefore not on this statement.
 *
 * No figure on this page is computed here. The view model in
 * `src/composition/statements` did the bigint arithmetic and told this page
 * whether it ties out.
 */
import { notFound } from "next/navigation";
import { ACCOUNT_LABEL, REFUSAL_REASONS } from "@/contracts";
import { ScopeLabel } from "@/components/ScopeLabel";
import { Badge, KeyValue, Metric, MetricRow, Page, Panel, StatusDot, fmt } from "@/components/ui";
import {
  EXCLUSION_COPY,
  PAYOUT_STATE_COPY,
  PAYOUT_STATE_LABEL,
  assembleStatement,
  loadStatementDetail,
  parseDeclaredRatePpm,
  withholdingPreview,
} from "@/composition/statements";
import { getAuthContext } from "@/server/auth/context";
import { PayoutControls } from "./PayoutControls";
import { PrintButton } from "./PrintButton";

export const dynamic = "force-dynamic";

/**
 * Print rules, scoped to this route because `globals.css` belongs to Wave 0.
 * The navigation chrome disappears; the scope labels do NOT — a printed
 * statement that drops "Crosscourse makes no tax determination" is exactly the
 * document this product must never produce.
 */
const PRINT_CSS = `
@media print {
  header, aside:not([data-scope-label]) { display: none !important; }
  .cc-noprint { display: none !important; }
  html, body { background: #ffffff !important; }
  main { display: block !important; }
  section { border-color: #b9c3cb !important; break-inside: avoid; }
  a[href]:after { content: ""; }
  @page { margin: 14mm; }
}
`;

export default async function StatementDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ statementId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { statementId } = await params;
  const query = await searchParams;
  const ctx = await getAuthContext();
  const detail = await loadStatementDetail(ctx, statementId);
  if (detail === null) notFound();

  const { view, events, reconciliation } = detail;
  const statement = view.statement;

  const rawRate = query["withholdingPpm"];
  const declaredRatePpm = parseDeclaredRatePpm(typeof rawRate === "string" ? rawRate : null);
  const preview = declaredRatePpm === null ? null : withholdingPreview(view, declaredRatePpm);

  // Re-assembled from the transactions this role can actually read, so the
  // exclusions behind `excludedUnreconciledCount` are named rather than counted.
  const reassembled =
    events.length === 0
      ? null
      : assembleStatement({
          tenantId: statement.tenantId,
          partyId: statement.partyId,
          partyName: statement.partyName,
          periodFrom: statement.periodFrom,
          periodTo: statement.periodTo,
          events,
          reconciliation,
          statementId: String(statement.id),
          payoutState: statement.payoutState,
        });

  return (
    <Page
      breadcrumb={[{ label: "Statements", href: "/statements" }, { label: statement.partyName }]}
      title={`Statement — ${statement.partyName}`}
      subtitle={
        <>
          {fmt.dateRange(statement.periodFrom.slice(0, 10), statement.periodTo.slice(0, 10))} ·
          assembled from reconciled transactions only ·{" "}
          <span className="font-mono text-[11px]">{String(statement.id)}</span>
        </>
      }
      actions={<PrintButton />}
      notice={
        <>
          <ScopeLabel kind="tax" />
          {view.hasExclusions && (
            <p
              role="status"
              className="rounded border border-warn px-3 py-2 text-[12px] leading-5 text-ink"
            >
              <strong>
                {fmt.integer(view.excludedUnreconciledCount)} transaction
                {view.excludedUnreconciledCount === 1 ? "" : "s"} in this period{" "}
                {view.excludedUnreconciledCount === 1 ? "is" : "are"} not on this statement.
              </strong>{" "}
              {REFUSAL_REASONS.UNRECONCILED} They are listed below with their reason codes. Nothing
              was estimated in their place.
            </p>
          )}
          {(!view.netPayableTiesOut || !view.linesTieOut) && (
            <p role="alert" className="rounded border border-bad px-3 py-2 text-[12px] text-ink">
              This stored statement does not tie out when recomputed. Lines total{" "}
              {fmt.money(view.lineTotal)} and basis less withholding is{" "}
              {fmt.money(view.recomputedNetPayable)}, against a stored net payable of{" "}
              {fmt.money(statement.netPayable)}. Do not send it.
            </p>
          )}
        </>
      }
    >
      <style dangerouslySetInnerHTML={{ __html: PRINT_CSS }} />

      <Panel title="Statement summary">
        <MetricRow>
          <Metric
            label="Gross earned"
            value={fmt.money(statement.grossEarned)}
            sublabel="This party's own settlement lines on reconciled sales. Platform fees came out of the gross before any share existed and never appear here."
          />
          <Metric
            label="Refunds reversed"
            value={fmt.money(statement.refundsReversed)}
            sublabel="A refund reverses the stored original lines. It is never recomputed under current rules."
          />
          <Metric
            label="Net payable"
            value={fmt.money(statement.netPayable)}
            sublabel="Gross earned, less refunds reversed, less declared withholding. Recomputed on load and checked against the stored figure."
          />
        </MetricRow>
      </Panel>

      <Panel title="Line detail by account" flush>
        <table className="w-full border-collapse text-[12px]">
          <caption className="border-b border-line px-3 py-2 text-left text-[11px] text-ink-soft">
            Every line on this statement, by ledger account. The lines sum to net payable; that sum
            is checked, not assumed.
          </caption>
          <thead>
            <tr>
              <th scope="col" className="border-b border-line px-3 py-1.5 text-left font-semibold text-ink-soft">
                Line
              </th>
              <th scope="col" className="border-b border-line px-3 py-1.5 text-left font-semibold text-ink-soft">
                Account
              </th>
              <th scope="col" className="border-b border-line px-3 py-1.5 text-right font-semibold text-ink-soft">
                Events
              </th>
              <th scope="col" className="border-b border-line px-3 py-1.5 text-right font-semibold text-ink-soft">
                Amount
              </th>
            </tr>
          </thead>
          <tbody>
            {statement.lines.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-3 py-6 text-ink-soft">
                  No lines. Nothing in this period was reconciled, so nothing is payable.
                </td>
              </tr>
            ) : (
              statement.lines.map((line, i) => (
                <tr key={`${line.account}-${i}`} className="border-b border-line">
                  <td className="px-3 py-1.5">{line.label}</td>
                  <td className="px-3 py-1.5 text-ink-soft">{ACCOUNT_LABEL[line.account]}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{fmt.integer(line.eventCount)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{fmt.moneySigned(line.amount)}</td>
                </tr>
              ))
            )}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={3} className="px-3 py-1.5 text-right font-semibold">
                Net payable
              </td>
              <td className="px-3 py-1.5 text-right font-semibold tabular-nums">
                {fmt.money(statement.netPayable)}
              </td>
            </tr>
          </tfoot>
        </table>
      </Panel>

      <Panel
        title="Withholding — declared rate, visible arithmetic"
        note="Crosscourse makes no tax determination. It records a rate the operator declared and shows the multiplication."
      >
        <div className="max-w-2xl">
          <KeyValue
            rows={[
              {
                label: "Basis",
                value: fmt.money(view.basis),
                note: "Gross earned less refunds reversed.",
              },
              {
                label: "Declared withholding",
                value: fmt.money(statement.withholdingDeclared),
                note: "Recorded from an operator declaration, not derived from any tax rule.",
              },
              {
                label: "Rate implied by that amount",
                value: view.impliedRatePpm === null ? "—" : fmt.percentFromPpm(view.impliedRatePpm),
                note:
                  view.impliedRatePpm === null
                    ? "The basis is zero, so no rate can be implied. It is shown as an em dash rather than as 0%."
                    : `${fmt.integer(view.impliedRatePpm)} ppm — derived from the declared amount over the basis so a counterparty can check the figure without ledger.read.`,
              },
              {
                label: "Net payable, recomputed",
                value: fmt.money(view.recomputedNetPayable),
                note: view.netPayableTiesOut
                  ? "Matches the stored net payable to the minor unit."
                  : "Does NOT match the stored net payable.",
              },
            ]}
          />

          <form method="get" className="cc-noprint mt-4 flex flex-wrap items-end gap-2 border-t border-line pt-3">
            <label htmlFor="withholdingPpm" className="text-[12px] text-ink-soft">
              Declare a rate to see the arithmetic (integer ppm; 150000 = 15%)
              <input
                id="withholdingPpm"
                name="withholdingPpm"
                inputMode="numeric"
                defaultValue={declaredRatePpm === null ? "" : String(declaredRatePpm)}
                className="mt-1 block w-40 rounded border border-line bg-panel px-2 py-1 text-[12px] tabular-nums text-ink"
              />
            </label>
            <button
              type="submit"
              className="rounded border border-line px-2.5 py-1 text-[12px] font-medium text-ink-soft hover:border-accent hover:text-accent"
            >
              Show the calculation
            </button>
            <span className="text-[11px] text-ink-soft">
              Nothing is stored. This is arithmetic, not advice.
            </span>
          </form>

          {preview !== null && (
            <div className="mt-3 rounded border border-line px-3 py-2">
              <p className="text-[12px] text-ink">
                {fmt.money(preview.basis)} × {fmt.percentFromPpm(preview.declaredRatePpm)} ={" "}
                <strong>{fmt.money(preview.amount)}</strong>, leaving{" "}
                {fmt.money(preview.netAfterWithholding)}.
              </p>
              <p className="mt-1 font-mono text-[11px] text-ink-soft">{preview.formula}</p>
              <p className="mt-1 text-[11px] text-ink-soft">
                Computed in integer minor units and truncated toward zero, so a declared deduction is
                never rounded up. This preview is not stored: {REFUSAL_REASONS.READ_ONLY_DEMO}
              </p>
            </div>
          )}
        </div>
      </Panel>

      {reassembled !== null && (
        <Panel
          title="Transactions excluded from this statement"
          note="Re-assembled from the transactions your role can read, so every exclusion is named rather than counted."
        >
          {reassembled.excluded.length === 0 ? (
            <p className="text-[12px] text-ink-soft">
              Every transaction naming this party in this period is reconciled and included. The
              statement omits nothing.
            </p>
          ) : (
            <table className="w-full border-collapse text-[12px]">
              <thead>
                <tr>
                  <th scope="col" className="border-b border-line px-3 py-1.5 text-left font-semibold text-ink-soft">
                    Event
                  </th>
                  <th scope="col" className="border-b border-line px-3 py-1.5 text-left font-semibold text-ink-soft">
                    Occurred
                  </th>
                  <th scope="col" className="border-b border-line px-3 py-1.5 text-left font-semibold text-ink-soft">
                    Why it is excluded
                  </th>
                  <th scope="col" className="border-b border-line px-3 py-1.5 text-right font-semibold text-ink-soft">
                    This party&rsquo;s share
                  </th>
                </tr>
              </thead>
              <tbody>
                {reassembled.excluded.map((row) => (
                  <tr key={String(row.eventId)} className="border-b border-line last:border-b-0">
                    <td className="px-3 py-1.5 font-mono text-[11px]">{String(row.eventId)}</td>
                    <td className="px-3 py-1.5 text-ink-soft">{fmt.instant(row.occurredAt)}</td>
                    <td className="px-3 py-1.5">
                      <Badge tone="warn">{fmt.humanize(row.reason)}</Badge>
                      <span className="mt-0.5 block text-[11px] text-ink-soft">
                        {EXCLUSION_COPY[row.reason]}
                        {row.reasonCode !== null && ` (${row.reasonCode})`}
                      </span>
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{fmt.money(row.partyAmount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="mt-3 text-[11px] leading-4 text-ink-soft">
            Re-assembled net payable from reconciled transactions alone:{" "}
            <span className="tabular-nums">{fmt.money(reassembled.statement.netPayable)}</span>. Where
            that differs from the stored figure above, the difference is the money currently held off
            this statement — not a rounding error and not a discrepancy to paper over.
          </p>
        </Panel>
      )}

      <Panel
        title="Payout state"
        note="Record-keeping only. Crosscourse never transmits funds."
      >
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <StatusDot
            tone={statement.payoutState === "marked_paid" ? "good" : statement.payoutState === "approved" ? "accent" : "neutral"}
            label={PAYOUT_STATE_LABEL[statement.payoutState]}
          />
          <span className="text-[11px] text-ink-soft">draft → approved → marked paid. Forward only, one step at a time.</span>
        </div>
        <PayoutControls statementId={String(statement.id)} action={view.payout} />
        <p className="mt-3 max-w-2xl text-[11px] leading-4 text-ink-soft">
          {PAYOUT_STATE_COPY.marked_paid} There is no payment integration in this product and none is
          implied by any state above.
        </p>
      </Panel>
    </Page>
  );
}
