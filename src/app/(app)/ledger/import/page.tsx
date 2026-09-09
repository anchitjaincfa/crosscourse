/**
 * /ledger/import — ingest a platform report.
 *
 * The surface exists to make two invariants visible rather than claimed:
 *
 *  - IDEMPOTENCY. The two-pass replay below runs the real importer twice over
 *    the same file, from an empty ledger, and prints both summaries. Pass two
 *    reports `inserted: 0, duplicates: N`. It is computed on every render by
 *    the same `planImport` the Import button uses.
 *  - INGESTION NEVER FAILS CLOSED. Quoting fails closed; ingestion does not.
 *    Rows whose dimensions no rule covers are imported and marked
 *    `unvalidated`, and the replay's own counts show it.
 */
import { ScopeLabel } from "@/components/ScopeLabel";
import { Page, Panel, Section } from "@/components/ui";
import { isoInstant } from "@/contracts";
import { getAuthContext } from "@/server/auth/context";
import { storageIsWritable } from "@/server";
import { SEEDED_REPORTS, excerptOf, replayTwice } from "@/composition/ledger";
import { LedgerTabs } from "../LedgerTabs";
import { ImportConsole, type ReportChoice } from "./ImportConsole";
import { ReplayTable } from "./ReplayTable";

const REPLAY_AT = isoInstant("2026-10-01T06:00:00.000Z");

export default async function ImportPage() {
  const ctx = await getAuthContext();
  const tenantId = ctx.tenantId;

  const primary = SEEDED_REPORTS[0];
  const passes = primary === undefined
    ? []
    : replayTwice(primary.rows, { tenantId, importedAt: REPLAY_AT });

  const choices: readonly ReportChoice[] = SEEDED_REPORTS.map((report) => ({
    id: report.id,
    label: report.label,
    description: report.description,
    rowCount: report.rows.length,
    excerpt: excerptOf(report.rows, 1),
  }));

  return (
    <Page
      title="Import a platform report"
      subtitle="Imported amounts are authoritative. A settlement quote validates them and never replaces them, and a missing platform rule can only ever produce an unvalidated reconciliation — it never rejects a row."
      breadcrumb={[{ label: "Crosscourse" }, { label: "Ledger", href: "/ledger" }, { label: "Import" }]}
      notice={<ScopeLabel kind="simulated" />}
    >
      <LedgerTabs active="/ledger/import" />

      <Panel
        title="Idempotency, demonstrated"
        note="The same file imported twice, from an empty ledger, by the same importer the button below uses."
      >
        <ReplayTable
          reportLabel={primary?.label ?? "—"}
          passes={passes.map((pass) => ({ pass: pass.pass, ...pass.summary }))}
        />
        <p className="mt-3 text-[12px] leading-5 text-ink-soft">
          The key is all six parts — platform account, event type, transaction id, transaction
          version, currency and line id. A transaction id on its own is not a key: a platform
          restates a transaction under a new version, reports the same id on two accounts, and
          splits one order across lines. Pass two inserts nothing because every one of the six
          components already matched.
        </p>
      </Panel>

      <ImportConsole reports={choices} writable={storageIsWritable()} />

      <Panel title="What the shipped report contains">
        <Section
          heading="Deliberate cases"
          description="The corpus ships these so the awkward paths are real rather than described."
        >
          <ul className="flex list-disc flex-col gap-1 pl-4 text-[12px] leading-5 text-ink-soft">
            <li>
              Rows on an owned checkout, a stablecoin rail and an Egyptian buyer — dimensions no
              settlement rule covers. They import, and reconcile as accepted-but-unchecked.
            </li>
            <li>
              Refunds inside the guarantee window and chargebacks. Each reverses the stored original
              lines exactly; neither is recomputed under current rules.
            </li>
            <li>
              Reserve holds with their matching releases. A reserve reclassifies available cash as
              restricted. It is not an expense and does not change contribution.
            </li>
            <li>
              A byte-identical duplicate set, so idempotency can be shown rather than asserted.
            </li>
          </ul>
        </Section>
      </Panel>
    </Page>
  );
}
