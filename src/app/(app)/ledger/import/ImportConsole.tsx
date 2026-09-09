"use client";

/**
 * The import console.
 *
 * It shows FOUR things, in this order, because that is the order an operator
 * needs them:
 *   - what is about to be imported (the preview, computed against the ledger's
 *     existing six-part keys);
 *   - what the store actually did (the repository's own summary), or the
 *     refusal, rendered with `RefusalNotice` — never a silent drop;
 *   - what could not be parsed;
 *   - the honest caveat on anything unvalidated.
 */
import { useActionState } from "react";
import { KeyValue, Metric, MetricRow, Panel, RefusalNotice, Section, fmt } from "@/components/ui";
import { runImportAction } from "./actions";
import { EMPTY_IMPORT_STATE, type ImportActionState } from "./state";

export interface ReportChoice {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly rowCount: number;
  readonly excerpt: string;
}

export function ImportConsole({
  reports,
  writable,
}: {
  readonly reports: readonly ReportChoice[];
  readonly writable: boolean;
}) {
  const [state, formAction, pending] = useActionState<ImportActionState, FormData>(
    runImportAction,
    EMPTY_IMPORT_STATE,
  );

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Panel
        title="Select a platform report"
        note="Amounts in the file are authoritative. The settlement quote validates them; it never replaces them."
      >
        <form action={formAction} className="flex flex-col gap-4">
          <fieldset className="flex flex-col gap-2">
            <legend className="sr-only">Report to import</legend>
            {reports.map((report, index) => (
              <label key={report.id} className="flex items-start gap-2 rounded border border-line p-2.5">
                <input
                  type="radio"
                  name="source"
                  value={report.id}
                  defaultChecked={index === 0}
                  className="mt-1"
                />
                <span className="min-w-0">
                  <span className="block font-mono text-[12px] font-semibold">
                    {report.label}
                    <span className="ml-2 font-sans font-normal text-ink-soft">
                      {fmt.integer(report.rowCount)} rows
                    </span>
                  </span>
                  <span className="mt-0.5 block text-[11px] leading-4 text-ink-soft">
                    {report.description}
                  </span>
                </span>
              </label>
            ))}
            <label className="flex items-start gap-2 rounded border border-line p-2.5">
              <input type="radio" name="source" value="paste" className="mt-1" />
              <span className="min-w-0 flex-1">
                <span className="block text-[12px] font-semibold">Paste report rows</span>
                <span className="mt-0.5 block text-[11px] leading-4 text-ink-soft">
                  A JSON array, or one JSON object per line. Every row is parsed through{" "}
                  <code className="font-mono">zImportRow</code> before anything is imported.
                </span>
                <textarea
                  name="pasted"
                  rows={6}
                  spellCheck={false}
                  placeholder={reports[0]?.excerpt ?? "[]"}
                  className="mt-2 w-full rounded border border-line bg-paper p-2 font-mono text-[11px] leading-4 text-ink"
                />
              </span>
            </label>
          </fieldset>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={pending}
              className="rounded border border-accent px-3 py-1.5 text-[12px] font-semibold text-accent hover:bg-accent-soft disabled:opacity-50"
            >
              {pending ? "Importing…" : "Import"}
            </button>
            {!writable && (
              <span className="text-[11px] text-ink-soft">
                This deployment has no database configured, so the write will be refused — visibly,
                with a reason. The preview below is still computed for real.
              </span>
            )}
          </div>
        </form>
      </Panel>

      {state.ran && (
        <Panel title={`Result — ${state.sourceLabel}`}>
          <div className="flex flex-col gap-4">
            {state.fatal !== undefined && (
              <p role="alert" className="rounded border border-bad bg-bad/5 px-3 py-2 text-[12px]">
                {state.fatal}
              </p>
            )}

            {state.preview !== null && (
              <Section
                heading="Preview — what this file adds"
                description="Computed against the six-part transaction keys already in the ledger, before anything was written."
              >
                <MetricRow>
                  <Metric label="Received" value={fmt.integer(state.preview.received)} sublabel="Rows in the file." />
                  <Metric
                    label="Inserted"
                    value={fmt.integer(state.preview.inserted)}
                    tone={state.preview.inserted === 0 ? "neutral" : "accent"}
                    sublabel="Rows whose six-part key is new."
                  />
                  <Metric
                    label="Duplicates"
                    value={fmt.integer(state.preview.duplicates)}
                    sublabel="Key already present. Re-importing a file inserts nothing."
                  />
                  <Metric label="Matched" value={fmt.integer(state.preview.matched)} tone="good" sublabel="Quote agrees to the minor unit." />
                  <Metric label="Variance" value={fmt.integer(state.preview.variance)} tone="warn" sublabel="Quote disagrees. The report still stands." />
                  <Metric
                    label="Accepted, not checked"
                    value={fmt.integer(state.preview.unvalidated)}
                    sublabel="No rule covers these dimensions. Expected, and never a blocker."
                  />
                </MetricRow>
              </Section>
            )}

            {state.duplicateKeys.length > 0 && (
              <Section
                heading="Duplicate keys detected"
                description="All six components matched a key already in the ledger, so nothing was inserted for these rows."
              >
                <ul className="flex flex-col gap-1">
                  {state.duplicateKeys.map((key) => (
                    <li key={key} className="font-mono text-[11px] text-ink-soft">{key}</li>
                  ))}
                </ul>
              </Section>
            )}

            {state.refused !== null && (
              <RefusalNotice
                action="Import platform report"
                outcome={{
                  ok: false,
                  refusedBecause: state.refused.code,
                  ...(state.refused.detail === undefined ? {} : { detail: state.refused.detail }),
                }}
              />
            )}

            {state.written !== null && (
              <Section heading="Written to storage" description="The repository's own summary, not this page's arithmetic.">
                <KeyValue
                  columns={2}
                  rows={[
                    { label: "Submitted", value: fmt.integer(state.written.received) },
                    { label: "Inserted", value: fmt.integer(state.written.inserted) },
                    { label: "Duplicates", value: fmt.integer(state.written.duplicates) },
                    { label: "Matched", value: fmt.integer(state.written.matched) },
                    { label: "Variance", value: fmt.integer(state.written.variance) },
                    { label: "Accepted, not checked", value: fmt.integer(state.written.unvalidated) },
                  ]}
                />
              </Section>
            )}

            {state.parseFailures.length > 0 && (
              <Section
                heading="Rows that were not imported"
                description="These did not parse as an ImportRow. They were reported, not guessed at."
              >
                <ul className="flex flex-col gap-1">
                  {state.parseFailures.map((failure) => (
                    <li key={failure} className="text-[11px] text-ink-soft">{failure}</li>
                  ))}
                </ul>
              </Section>
            )}

            {state.unresolvedReversals > 0 && (
              <p className="text-[11px] text-ink-soft">
                {fmt.integer(state.unresolvedReversals)} reversal
                {state.unresolvedReversals === 1 ? "" : "s"} referenced a sale that is not in the
                ledger. They were recorded as reported and marked accepted-but-unchecked; a reversal
                is never re-priced under current rules, so without the stored original there is
                nothing to check it against.
              </p>
            )}
          </div>
        </Panel>
      )}
    </div>
  );
}
