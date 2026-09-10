/**
 * Operator console — workspace admin.
 *
 * One question: is what this deployment is showing me actually backed by
 * anything, and if not, why not. So the page states four things and nothing
 * else — the storage mode, the versions stamped into every snapshot, what the
 * corpus binding produced, and what the last reseed did.
 *
 * Two rules it exists to demonstrate:
 *
 *  1. A REFUSED WRITE IS VISIBLE. With no database configured, Reseed does not
 *     grey out and it does not quietly succeed. It renders a `RefusalNotice`
 *     carrying `READ_ONLY_DEMO` from the shared reason registry.
 *  2. UI HIDING IS NOT AUTHORIZATION. The capability check is on the action, in
 *     the server, and the repository layer re-filters regardless. Hiding the
 *     button as well is a courtesy, not the control.
 */
import { ENGINE_VERSION, can, refused, type WriteOutcome } from "@/contracts";
import { KeyValue, Metric, MetricRow, Page, Panel, RefusalNotice, Section } from "@/components/ui";
import { count, humanize, instant } from "@/components/ui/format";
import { ScopeLabel } from "@/components/ScopeLabel";
import {
  bindCorpus,
  corpusRowCounts,
  reconciliationTally,
  repositories,
  seedDatabase,
  type SeedReport,
} from "@/server";
import { getAuthContext } from "@/server/auth/context";
import { lastReseed, recordReseed } from "./seed-state";

export const dynamic = "force-dynamic";

/**
 * Reseed.
 *
 * Refusal order, exactly as the repository layer applies it: not writable
 * first, then the capability. Both produce a `WriteOutcome` that is parked for
 * the next render, so neither can end as a silent no-op.
 */
async function reseedAction(): Promise<void> {
  "use server";
  const ctx = await getAuthContext();
  const at = new Date().toISOString();

  if (!can(ctx, "admin.settings")) {
    recordReseed({
      at,
      actor: ctx.displayName,
      outcome: refused<SeedReport>("NOT_AUTHORIZED", `role ${ctx.role} lacks admin.settings`),
    });
    return;
  }

  // `writable` is read from the repositories, not from an env var in the view:
  // the banner must say what a write would actually do.
  const repos = repositories(ctx);
  if (!repos.writable) {
    recordReseed({
      at,
      actor: ctx.displayName,
      outcome: refused<SeedReport>(
        "READ_ONLY_DEMO",
        "No database is configured for this deployment, so the corpus was not written.",
      ),
    });
    return;
  }

  const corpus = bindCorpus();
  let outcome: WriteOutcome<SeedReport>;
  try {
    const report = await seedDatabase({ corpus });
    outcome = report.ok
      ? { ok: true, value: report }
      : refused<SeedReport>("READ_ONLY_DEMO", "The seeder found no database configured.");
  } catch (error) {
    outcome = refused<SeedReport>(
      "READ_ONLY_DEMO",
      `The seed did not complete: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  recordReseed({ at, actor: ctx.displayName, outcome });
}

export default async function AdminPage() {
  // Idempotent. Binding here means this page reads the same corpus the seeder
  // writes, in read-only demo mode as well as against a live database.
  const corpus = bindCorpus();
  const ctx = await getAuthContext();
  const repos = repositories(ctx);
  const allowed = can(ctx, "admin.settings");
  const counts = corpusRowCounts(corpus);
  const tally = reconciliationTally(corpus);
  const receipt = lastReseed();
  const totalRows = counts.reduce((sum, row) => sum + row.rows, 0);

  return (
    <Page
      title="Workspace admin"
      breadcrumb={[{ label: "Crosscourse" }, { label: "Admin" }]}
      subtitle={
        <>
          Which corpus is bound, where its rows are stored, and what the last reseed did.
          Crosscourse makes no legal, tax or accounting determination on this page or any other.
        </>
      }
      notice={
        <>
          <ScopeLabel kind="simulated" />
          {!repos.writable && (
            <RefusalNotice
              action="Write to storage"
              outcome={refused<never>(
                "READ_ONLY_DEMO",
                "Reads on every surface are served from the bound corpus in memory. Reseed will be refused, not dropped.",
              )}
            />
          )}
        </>
      }
    >
      <Panel
        title="Deployment"
        note="Read from the repository layer, never inferred in the view."
      >
        <MetricRow>
          <Metric
            label="Database mode"
            value={repos.writable ? "Read–write" : "Read-only demo"}
            tone={repos.writable ? "good" : "warn"}
            sublabel={
              repos.writable
                ? "Supabase credentials are configured; writes are accepted and audited."
                : "No credentials configured. Every write is refused with a reason code."
            }
          />
          <Metric
            label="Corpus version"
            value={corpus.corpusVersion}
            sublabel="Stamped into every frozen forecast snapshot."
          />
          <Metric
            label="Engine version"
            value={ENGINE_VERSION}
            sublabel="Bumped whenever engine arithmetic changes."
          />
        </MetricRow>
      </Panel>

      <Panel
        title="Bound corpus"
        note={`${count(totalRows)} rows across ${count(counts.length)} collections. This is what the seeder writes.`}
        footer="An empty collection is a stated absence, not a failed load: the corpus freezes no forecast snapshots and declares no experiments, so fabricating either would put a checksum on a lie."
      >
        <Section
          heading="Rows per collection"
          description="Counted from the bound provider, before any database round trip."
        >
          <KeyValue
            columns={2}
            rows={counts.map((row) => ({
              label: humanize(row.collection),
              value: count(row.rows),
            }))}
          />
        </Section>
      </Panel>

      <Panel
        title="Reconciliation of the simulated history"
        note="Imported amounts are authoritative. A quote validates them; it never replaces them."
        footer="A row with no settlement rule on file reconciles as unvalidated and still imports. That is the contract, not a gap."
      >
        <MetricRow>
          <Metric label="Matched" value={count(tally.matched)} tone="good" />
          <Metric label="Variance" value={count(tally.variance)} tone={tally.variance > 0 ? "warn" : "neutral"} />
          <Metric
            label="Unvalidated"
            value={count(tally.unvalidated)}
            sublabel="No rule on file for these dimensions and date."
          />
        </MetricRow>
      </Panel>

      <Panel
        title="Reseed"
        note="Idempotent: every table is upserted on its natural key, and an imported transaction key is never overwritten."
        actions={
          allowed ? (
            <form action={reseedAction}>
              <button
                type="submit"
                className="rounded border border-line px-2.5 py-1 text-[12px] font-medium hover:border-accent hover:text-accent"
              >
                Reseed from corpus
              </button>
            </form>
          ) : undefined
        }
        footer="The receipt below is held in this server instance only. A blank receipt means no reseed ran here, never that one failed."
      >
        {!allowed && (
          <RefusalNotice
            action="Reseed from corpus"
            outcome={refused<never>("NOT_AUTHORIZED", `role ${ctx.role} lacks admin.settings`)}
          />
        )}
        {receipt === null ? (
          <p className="text-[12px] text-ink-soft">No reseed has run in this server instance.</p>
        ) : receipt.outcome.ok ? (
          <SeedReceipt at={receipt.at} actor={receipt.actor} report={receipt.outcome.value} />
        ) : (
          <RefusalNotice action="Reseed from corpus" outcome={receipt.outcome} />
        )}
      </Panel>
    </Page>
  );
}

/** What the seeder actually wrote, table by table. */
function SeedReceipt({
  at,
  actor,
  report,
}: {
  readonly at: string;
  readonly actor: string;
  readonly report: SeedReport;
}) {
  const written = Object.entries(report.written).sort(([a], [b]) => a.localeCompare(b));
  return (
    <div className="flex flex-col gap-3">
      <KeyValue
        columns={2}
        rows={[
          { label: "Ran at", value: instant(at) },
          { label: "Ran by", value: actor },
          { label: "Corpus version", value: report.corpusVersion },
          {
            label: "Transaction keys inserted",
            value: count(report.transactionKeysInserted),
            note: `${count(report.transactionKeysAlreadyPresent)} already present and left untouched`,
          },
          {
            label: "Forecast snapshots inserted",
            value: count(report.snapshotsInserted),
            note: `${count(report.snapshotsAlreadyFrozen)} already frozen and never overwritten`,
          },
        ]}
      />
      <Section heading="Rows written per table">
        <KeyValue
          columns={2}
          rows={written.map(([table, rows]) => ({ label: humanize(table), value: count(rows) }))}
        />
      </Section>
    </div>
  );
}
