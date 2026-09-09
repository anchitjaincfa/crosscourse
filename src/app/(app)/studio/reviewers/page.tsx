/**
 * /studio/reviewers — the reviewer and vendor directory.
 *
 * A DIRECTORY, deliberately and only. No messaging, no contracting, no
 * invoicing, no fund movement. It answers one question: who could sign off a
 * native review in this locale, at what declared rate and SLA, and what are they
 * already carrying.
 *
 * The named native reviewer sign-off is the real quality bar in this product —
 * every computable check exists because a metadata check cannot replace it — so
 * a locale with no reviewer is a capacity gap worth naming out loud.
 */
import { getAuthContext } from "@/server/auth/context";
import { SIGNOFF_SEAM_NOTE, loadReviewerDirectory, studioRepositories } from "@/composition/studio";
import { ScopeLabel } from "@/components/ScopeLabel";
import { EmptyState, Metric, MetricRow, Page, Panel, Pill, fmt } from "@/components/ui";
import { ReviewerTable, type ReviewerTableRow } from "./reviewer-table";

export const dynamic = "force-dynamic";

export default async function ReviewersPage() {
  const ctx = await getAuthContext();
  const repos = studioRepositories(ctx);
  const directory = await loadReviewerDirectory(ctx, repos);

  const rows: ReviewerTableRow[] = directory.rows.map((row) => ({
    id: String(row.reviewer.id),
    name: row.reviewer.name,
    locale: row.reviewer.locale,
    localeName: row.localeName,
    specialisms: row.reviewer.specialisms,
    hourlyRate: row.reviewer.hourlyRate,
    slaDays: row.reviewer.slaDays,
    assignments: row.assignments,
    signedCount: row.signedEditionIds.length,
  }));

  const assigned = rows.reduce((acc, r) => acc + r.assignments.length, 0);

  return (
    <Page
      title="Reviewers"
      subtitle={
        <>
          Named native reviewers, by locale. This is the human gate: no computed check substitutes
          for a named reviewer&rsquo;s sign-off, and an edition without one is unreviewed, not
          passing.
        </>
      }
      breadcrumb={[{ label: "Studio", href: "/studio" }, { label: "Reviewers" }]}
      notice={<ScopeLabel kind="simulated" />}
    >
      <Panel title="Coverage">
        <MetricRow>
          <Metric
            label="Reviewers on file"
            value={fmt.integer(rows.length)}
            sublabel="Declared records. Contactability, rate and SLA are stated attributes, not verified facts."
          />
          <Metric
            label="Edition assignments"
            value={fmt.integer(assigned)}
            sublabel="Derived from locale. There are no contracts in this product, so nothing here is an engagement."
          />
          <Metric
            label="Locales with no reviewer"
            value={fmt.integer(directory.localesWithoutReviewer.length)}
            tone={directory.localesWithoutReviewer.length > 0 ? "warn" : "good"}
            sublabel="An edition in one of these cannot obtain the sign-off that launch requires."
          />
        </MetricRow>

        {directory.localesWithoutReviewer.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-line pt-3">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-soft">
              Uncovered locales
            </span>
            {directory.localesWithoutReviewer.map((locale) => (
              <Pill key={locale} tone="warn">
                {locale}
              </Pill>
            ))}
          </div>
        )}
      </Panel>

      <Panel title="Directory" note="Directory only: no messaging, no contracts, no invoicing." flush>
        {rows.length === 0 ? (
          <div className="p-3">
            <EmptyState
              title="No reviewers visible"
              detail="This role can reach no reviewer records in this workspace. That is the audience projection, not an empty directory."
            />
          </div>
        ) : (
          <ReviewerTable rows={rows} />
        )}
      </Panel>

      <Panel title="Where sign-offs come from">
        <p className="text-[12px] text-ink-soft">{SIGNOFF_SEAM_NOTE}</p>
      </Panel>
    </Page>
  );
}
