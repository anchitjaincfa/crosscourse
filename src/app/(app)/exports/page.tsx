/**
 * Exports — reproducible extracts of exactly what you can already see.
 *
 * Two deliberate absences:
 *   1. THERE IS NO TENANT-WIDE DUMP and no export-everything button. Each
 *      extract is one table, read through the same tenant- and audience-scoped
 *      repositories that render the screens. A rights holder exporting
 *      statements gets their own statements, because the repository filtered
 *      them, not because this page hid a button.
 *   2. There is no spreadsheet workbook and no PDF generator. CSV is
 *      hand-rolled with correct escaping; the printable documents are HTML with
 *      print CSS, which every browser can turn into a PDF without this product
 *      shipping a rendering engine.
 */
import type { Metadata } from "next";
import Link from "next/link";
import { ScopeLabel } from "@/components/ScopeLabel";
import { EmptyState, KeyValue, Page, Panel, Section, instant as fmtInstant, money as fmtMoney } from "@/components/ui";
import { getAuthContext } from "@/server/auth/context";
import {
  EXPORTABLE_TABLES,
  EXPORT_TABLE_LABEL,
  EXPORT_TABLE_NOTE,
  exportRepositories,
  usingLocalDemoCorpus,
  type ExportableTable,
} from "@/composition/site";

export const metadata: Metadata = { title: "Exports — Crosscourse" };
export const dynamic = "force-dynamic";

export default async function ExportsPage() {
  const ctx = await getAuthContext();
  const repos = exportRepositories(ctx);

  const [opportunities, editions, ledgerEvents, statements] = await Promise.all([
    repos.opportunities.list(ctx),
    repos.editions.list(ctx),
    repos.ledger.listEvents(ctx),
    repos.ledger.listStatements(ctx),
  ]);

  const counts: Readonly<Record<ExportableTable, number>> = {
    opportunities: opportunities.length,
    editions: editions.length,
    ledger_events: ledgerEvents.length,
    statements: statements.length,
  };

  return (
    <Page
      title="Exports"
      breadcrumb={[{ label: "Crosscourse", href: "/" }, { label: "Exports" }]}
      subtitle={
        <>
          Everything here is an extract of what your role can already read. There is no
          tenant-wide dump and no export-everything button: each file is one table, filtered by
          the same repository that renders the screen it came from.
        </>
      }
      notice={<ScopeLabel kind="simulated" />}
    >
      <Panel
        title="CSV extracts"
        note="Money exports as minor units beside its currency. Nothing is ever written as a float."
      >
        <div className="flex flex-col gap-4">
          <ul className="flex flex-col divide-y divide-[var(--color-line)] border-y border-line">
            {EXPORTABLE_TABLES.map((table) => (
              <li key={table} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold">{EXPORT_TABLE_LABEL[table]}</p>
                  <p className="mt-0.5 max-w-2xl text-[12px] leading-5 text-ink-soft">
                    {EXPORT_TABLE_NOTE[table]}
                  </p>
                </div>
                <span className="text-[12px] tabular-nums text-ink-soft">
                  {counts[table]} {counts[table] === 1 ? "row" : "rows"}
                </span>
                <a
                  href={`/exports/csv/${table}`}
                  className="rounded border border-accent px-2.5 py-1 text-[12px] font-medium text-accent hover:bg-accent-soft"
                >
                  Download CSV
                </a>
              </li>
            ))}
          </ul>
          <p className="text-[11px] leading-4 text-ink-soft">
            A field beginning <code className="font-mono">=</code>,{" "}
            <code className="font-mono">+</code>, <code className="font-mono">@</code> or a tab is
            prefixed with an apostrophe so a spreadsheet opens it as text rather than as a formula.
            A leading minus sign is left alone when the field is a number, because that is a
            negative amount, not an injection.
          </p>
        </div>
      </Panel>

      <Panel
        title="Printable opportunity memos"
        note="Every assumption with its provenance and its source date. Print to PDF from the browser."
      >
        {opportunities.length === 0 ? (
          <EmptyState
            title="No opportunities are readable in this workspace"
            detail="Your role can read no opportunity rows, so there is nothing to write a memo from."
          />
        ) : (
          <ul className="flex flex-col divide-y divide-[var(--color-line)] border-y border-line">
            {opportunities.map((opportunity) => (
              <li key={opportunity.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-2.5">
                <span className="min-w-0 flex-1 text-[13px]">{opportunity.title}</span>
                <span className="text-[11px] uppercase tracking-wider text-ink-soft">
                  {opportunity.stage}
                </span>
                <Link
                  href={`/exports/memo/${opportunity.id}`}
                  className="text-[12px] text-accent underline decoration-dotted"
                >
                  Open memo
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel
        title="Printable statements"
        note="Generated only from reconciled transactions, and each one says how many it excluded."
      >
        {statements.length === 0 ? (
          <EmptyState
            title="No statements are readable in this workspace"
            detail="Statements are party-scoped: you see your own, and an operator sees all of them."
          />
        ) : (
          <ul className="flex flex-col divide-y divide-[var(--color-line)] border-y border-line">
            {statements.map((statement) => (
              <li key={statement.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-2.5">
                <span className="min-w-0 flex-1 text-[13px]">{statement.partyName}</span>
                <span className="text-[12px] text-ink-soft">
                  {fmtInstant(statement.periodFrom)} → {fmtInstant(statement.periodTo)}
                </span>
                <span className="text-[12px] tabular-nums">{fmtMoney(statement.netPayable)}</span>
                <Link
                  href={`/exports/statement/${statement.id}`}
                  className="text-[12px] text-accent underline decoration-dotted"
                >
                  Open statement
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title="What this deployment is reading">
        <Section
          heading="Source"
          description="An export is only as trustworthy as the rows behind it, so the source is named rather than assumed."
        >
          <KeyValue
            rows={[
              {
                label: "Storage",
                value: repos.writable ? "Database (read-write)" : "Read-only demo mode",
                note: repos.writable
                  ? "Writes are accepted."
                  : "No database is configured. Every write is refused with a reason, never silently dropped.",
              },
              {
                label: "Rows",
                value: usingLocalDemoCorpus() ? "Simulated corpus (local)" : "Injected corpus provider",
                note: usingLocalDemoCorpus()
                  ? "No corpus provider has been wired into the server layer on this deployment, so these surfaces compose a read-only repository set over the simulated corpus directly. Same tenant and audience filtering; different source of rows."
                  : "The corpus provider wired into the server layer at composition time.",
              },
            ]}
          />
        </Section>
      </Panel>
    </Page>
  );
}
