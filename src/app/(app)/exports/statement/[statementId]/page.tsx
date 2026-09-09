/**
 * The printable party statement.
 *
 * A statement is the artefact a counterparty decides whether to trust you by,
 * so three things are on its face rather than in a footnote:
 *
 *  1. the settlement order the amounts were computed in — platform fees off the
 *     gross, affiliate on the NET, co-producers on the post-affiliate
 *     remainder, producer on the residual;
 *  2. how many transactions were EXCLUDED for not being reconciled, because a
 *     statement generated from unreconciled rows is a guess with a letterhead;
 *  3. that the payout state is record-keeping only. Crosscourse never transmits
 *     funds, and any withholding shown is a rate the operator declared, not a
 *     tax determination.
 */
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ScopeLabel } from "@/components/ScopeLabel";
import {
  Badge,
  KeyValue,
  StatusDot,
  humanize,
  instant as fmtInstant,
  money as fmtMoney,
} from "@/components/ui";
import { ACCOUNT_LABEL, CORPUS_VERSION, ENGINE_VERSION, SETTLEMENT_ORDER } from "@/contracts";
import { getAuthContext } from "@/server/auth/context";
import { exportRepositories } from "@/composition/site";
import { DocSection, PrintDocument } from "../../print";
import { PrintButton } from "../../PrintButton";

export const metadata: Metadata = { title: "Statement — Crosscourse" };
export const dynamic = "force-dynamic";

const cell = "border-b border-line px-2 py-1.5 align-top text-left";
const headCell = "border-b border-line px-2 py-1.5 text-left font-semibold text-ink-soft";

const ORDER_COPY: Readonly<Record<(typeof SETTLEMENT_ORDER)[number], string>> = {
  platform_fees_on_gross: "Platform fees are deducted from the commissionable gross.",
  affiliate_on_net: "The affiliate commission is computed on that net, never on the gross.",
  co_producers_on_post_affiliate_remainder:
    "Co-producers take their share of the post-affiliate remainder.",
  producer_takes_residual: "The producer takes the residual and absorbs all rounding.",
};

export default async function StatementPage({
  params,
}: {
  params: Promise<{ statementId: string }>;
}) {
  const { statementId } = await params;
  const ctx = await getAuthContext();
  const repos = exportRepositories(ctx);

  const statement = await repos.ledger.getStatement(ctx, statementId);
  if (statement === null) notFound();

  return (
    <PrintDocument
      actions={
        <>
          <PrintButton />
          <Link href="/exports" className="text-[12px] text-accent underline decoration-dotted">
            Back to exports
          </Link>
        </>
      }
    >
      <header className="cc-keep border-b border-line pb-4">
        <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-ink-soft">
          Crosscourse · statement
        </p>
        <h1 className="mt-2 text-[22px] font-semibold leading-tight tracking-tight">
          {statement.partyName}
        </h1>
        <p className="mt-2 flex flex-wrap items-center gap-2 text-[12px] text-ink-soft">
          <span>
            {fmtInstant(statement.periodFrom)} → {fmtInstant(statement.periodTo)}
          </span>
          <span aria-hidden="true">·</span>
          <Badge tone={statement.payoutState === "marked_paid" ? "good" : "neutral"}>
            {humanize(statement.payoutState)}
          </Badge>
        </p>
        <p className="mt-2 font-mono text-[10px] text-ink-soft">
          {statement.id} · party {statement.partyId} · engine {ENGINE_VERSION} · corpus{" "}
          {CORPUS_VERSION}
        </p>
      </header>

      <div className="mt-5 flex flex-col gap-2">
        <ScopeLabel kind="simulated" compact />
        <ScopeLabel kind="tax" compact />
      </div>

      {/* ----------------------------------------------------------- the lines */}
      <DocSection
        heading="Lines"
        note="Each line names the account it posted to and the number of events behind it."
      >
        <div className="min-w-0 overflow-x-auto">
          <table className="w-full min-w-max border-collapse text-[11px]">
            <thead>
              <tr>
                <th scope="col" className={headCell}>Line</th>
                <th scope="col" className={headCell}>Account</th>
                <th scope="col" className={`${headCell} text-right`}>Events</th>
                <th scope="col" className={`${headCell} text-right`}>Amount</th>
              </tr>
            </thead>
            <tbody>
              {statement.lines.length === 0 ? (
                <tr>
                  <td className={`${cell} text-ink-soft`} colSpan={4}>
                    No reconciled activity in this period.
                  </td>
                </tr>
              ) : (
                statement.lines.map((line, i) => (
                  <tr key={`${line.account}-${i}`}>
                    <td className={cell}>{line.label}</td>
                    <td className={cell}>{ACCOUNT_LABEL[line.account]}</td>
                    <td className={`${cell} text-right tabular-nums`}>{line.eventCount}</td>
                    <td className={`${cell} text-right tabular-nums`}>{fmtMoney(line.amount)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </DocSection>

      {/* --------------------------------------------------------------- totals */}
      <DocSection heading="Totals">
        <KeyValue
          rows={[
            { label: "Gross earned", value: fmtMoney(statement.grossEarned) },
            {
              label: "Refunds reversed",
              value: fmtMoney(statement.refundsReversed),
              note: "A refund reverses the stored original lines. It is never recomputed under today's rules.",
            },
            {
              label: "Withholding declared",
              value: fmtMoney(statement.withholdingDeclared),
              note: "Computed from a rate the operator declared. Crosscourse makes no tax determination.",
            },
            { label: "Net payable", value: <strong>{fmtMoney(statement.netPayable)}</strong> },
          ]}
        />
      </DocSection>

      {/* ------------------------------------------------------- how it was built */}
      <DocSection
        heading="How these amounts were computed"
        note="The order is the whole arithmetic. Applying the affiliate rate to the gross instead of the net silently misstates every split downstream."
      >
        <ol className="flex flex-col gap-1.5 text-[11px] leading-5">
          {SETTLEMENT_ORDER.map((step, i) => (
            <li key={step} className="flex gap-3">
              <span className="font-mono tabular-nums text-ink-soft">{i + 1}</span>
              <span>{ORDER_COPY[step]}</span>
            </li>
          ))}
        </ol>
      </DocSection>

      {/* ----------------------------------------------------------- exclusions */}
      <DocSection heading="What this statement excludes">
        <div className="flex flex-col gap-2">
          <p className="flex items-center gap-2 text-[12px]">
            <StatusDot
              tone={statement.excludedUnreconciledCount === 0 ? "good" : "warn"}
              label={`${statement.excludedUnreconciledCount} transaction${
                statement.excludedUnreconciledCount === 1 ? "" : "s"
              } excluded as unreconciled`}
            />
          </p>
          <p className="text-[11px] leading-5 text-ink-soft">
            A statement is generated only from reconciled transactions. An unreconciled row is not
            silently dropped and it is not quietly included: it is counted here, and it stays out
            of the totals until it reconciles. A row can be unreconciled because the reported
            settlement differs from the quote, or because no platform rule is on file for its
            dimensions — in which case the imported amount still stands, because an imported
            amount is authoritative.
          </p>
        </div>
      </DocSection>

      <footer className="mt-8 border-t border-line pt-3 text-[10px] leading-4 text-ink-soft">
        Payout states are record-keeping only: Crosscourse never transmits funds and initiates no
        payment. Amounts are held in minor units throughout — no floating-point value touches a
        money path — and journals balance per journal and per currency. Every figure here derives
        from a simulated corpus.
      </footer>
    </PrintDocument>
  );
}
