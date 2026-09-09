/**
 * Forecast vs actual.
 *
 * THIS IS NOT CALIBRATION, and the page says so in the shared scope label
 * rather than in a footnote. Synthetic history cannot validate a model, so
 * there is no accuracy score here, no hit rate, no reliability curve and no
 * "how good are our forecasts" number of any kind. Adding one would be the
 * single most dishonest thing this product could do.
 *
 * What it demonstrates is the discipline: a forecast is frozen at commit —
 * assumption set, corpus version, engine version, seed, draws, the canonical
 * input JSON, the canonical rule JSON and a SHA-256 digest over both — so the
 * number being compared against is provably the number that was believed
 * beforehand, and a later corpus edit cannot reprice it. A frozen snapshot is
 * immutable; an edit attempt is refused with FROZEN_SNAPSHOT.
 *
 * The three forecast numbers are shown separately and never combined. There is
 * no risk-adjusted P50 here: a median is not risk-adjusted.
 */
import {
  CORPUS_VERSION,
  ENGINE_VERSION,
  VARIANCE_CAUSE_LABEL,
  isoDate,
  type Experiment,
  type VarianceCause,
} from "@/contracts";
import { ScopeLabel } from "@/components/ScopeLabel";
import {
  Badge,
  EmptyState,
  ForecastTriad,
  KeyValue,
  Metric,
  MetricRow,
  Page,
  Panel,
  Pill,
  RefusalNotice,
  StatusDot,
  fmt,
} from "@/components/ui";
import {
  compareActualsToSnapshot,
  experimentViews,
  frozenSnapshotView,
  groupVarianceByCause,
  loadForecastsWorkspace,
  refuseSnapshotEdit,
  type VarianceAnnotation,
} from "@/composition/statements";
import { getAuthContext } from "@/server/auth/context";

export const dynamic = "force-dynamic";

const TODAY = "2026-09-09";

const DECISION_TONE: Readonly<Record<Experiment["decision"], "neutral" | "accent" | "good" | "bad">> = {
  running: "accent",
  continue: "neutral",
  kill: "bad",
  scale: "good",
};

export default async function ForecastsPage() {
  const ctx = await getAuthContext();
  const { snapshots, experiments, journals } = await loadForecastsWorkspace(ctx);

  const views = snapshots.map(frozenSnapshotView);
  const experimentRows = experimentViews(experiments, isoDate(TODAY));

  // No repository method reads back a recorded variance cause (see the report
  // filed with this branch), so there is nothing to group yet. The grouping is
  // implemented and tested; it renders the moment annotations are readable.
  const annotations: readonly VarianceAnnotation[] = [];
  const varianceGroups = groupVarianceByCause(annotations);

  return (
    <Page
      title="Forecast vs actual"
      subtitle={
        <>
          Frozen snapshots and what actually posted against them. Three numbers, reported
          separately: P50 contribution, probability of loss, and P90 peak working capital.
        </>
      }
      notice={
        <>
          <ScopeLabel kind="forecast" />
          <p className="rounded border border-line px-3 py-2 text-[12px] leading-5 text-ink-soft">
            <strong className="text-ink">This is not a calibration surface.</strong> The actuals
            below come from the same simulated corpus as the assumptions, so no accuracy claim can
            be made from them and none is made. What is demonstrated here is narrower and still
            worth something: the forecast was frozen, with a digest, before the fact.
          </p>
        </>
      }
    >
      <Panel
        title="What freezing records"
        note="Stamped into every snapshot so a later corpus edit cannot silently reprice a past decision."
      >
        <div className="max-w-2xl">
          <KeyValue
            columns={2}
            rows={[
              { label: "Engine version", value: <span className="font-mono">{ENGINE_VERSION}</span> },
              { label: "Corpus version", value: <span className="font-mono">{CORPUS_VERSION}</span> },
              { label: "Seed and draws", value: "Stored on the snapshot, so the run is reproducible" },
              { label: "Canonical input JSON", value: "Sorted keys, no whitespace variance" },
              { label: "Canonical rule JSON", value: "The exact settlement rule the port was bound to" },
              { label: "SHA-256", value: "Over both canonical strings, newline separated" },
            ]}
          />
        </div>
      </Panel>

      {views.length === 0 ? (
        <Panel title="Frozen forecasts">
          <EmptyState
            title="No forecast has been frozen in this workspace."
            detail={
              <>
                Snapshots are written at commit by the opportunity surface and read back through
                `forecasts.listSnapshots`. This deployment&rsquo;s corpus provider supplies none, so
                there is nothing to compare against — and this page shows that rather than
                back-filling a forecast now, which would defeat the entire point of freezing one
                beforehand.
              </>
            }
          />
        </Panel>
      ) : (
        views.map((view) => {
          const comparison = compareActualsToSnapshot(view.snapshot, journals);
          const refusal = refuseSnapshotEdit(view.snapshot);
          return (
            <Panel
              key={String(view.snapshot.id)}
              title={`Frozen forecast ${String(view.snapshot.id)}`}
              note={`Frozen ${fmt.instant(view.snapshot.frozenAt)} · as of ${fmt.date(view.snapshot.asOf)} · horizon to ${fmt.date(view.snapshot.horizonEnd)}`}
              actions={
                view.digestVerified ? (
                  <StatusDot tone="good" label="Digest re-derived and matches" />
                ) : (
                  <StatusDot tone="bad" label="Digest does NOT match the stored JSON" />
                )
              }
            >
              <ForecastTriad result={view.snapshot.result} idPrefix={`t-${String(view.snapshot.id)}`} />

              <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div>
                  <h3 className="text-[11px] font-semibold uppercase tracking-wider text-ink-soft">
                    The frozen record
                  </h3>
                  <div className="mt-2">
                    <KeyValue
                      rows={[
                        {
                          label: "Assumption set",
                          value: "Name and version are inside the canonical input JSON",
                          note: "Ids that only address the record are excluded from the digest on purpose: copying an assumption set to a second opportunity must produce the same hash, because it produces the same arithmetic.",
                        },
                        { label: "Seed", value: <span className="font-mono">{view.snapshot.seed}</span> },
                        { label: "Draws", value: fmt.integer(view.snapshot.draws) },
                        { label: "Engine", value: <span className="font-mono">{view.snapshot.engineVersion}</span> },
                        { label: "Corpus", value: <span className="font-mono">{view.snapshot.corpusVersion}</span> },
                        { label: "Rule snapshot", value: <span className="font-mono">{String(view.snapshot.ruleSnapshotId)}</span> },
                        {
                          label: "SHA-256",
                          value: <span className="font-mono text-[11px]">{view.digestShort}</span>,
                          note: `Re-derived from ${fmt.integer(view.inputBytes)} bytes of input JSON and ${fmt.integer(view.ruleBytes)} bytes of rule JSON on every load.`,
                        },
                      ]}
                    />
                  </div>
                </div>

                <div>
                  <h3 className="text-[11px] font-semibold uppercase tracking-wider text-ink-soft">
                    Actuals posted to date
                  </h3>
                  <div className="mt-2">
                    <KeyValue
                      rows={[
                        { label: "Revenue posted", value: fmt.money(comparison.revenueToDate) },
                        { label: "Costs posted", value: fmt.money(comparison.expensesToDate) },
                        {
                          label: "Contribution to date",
                          value: fmt.money(comparison.actualContributionToDate),
                          note: "From posted double-entry journals. Not annualised, not run-rated, not projected to the horizon.",
                        },
                        {
                          label: "Against frozen P50",
                          value: fmt.moneySigned(comparison.delta),
                          note: "A difference, not an error rate. The horizon has not closed and a partial period cannot score a forecast.",
                        },
                        {
                          label: "Journals read",
                          value: `${fmt.integer(comparison.journalCount)}${comparison.postedThrough === null ? "" : ` · through ${fmt.instant(comparison.postedThrough)}`}`,
                        },
                      ]}
                    />
                  </div>
                </div>
              </div>

              <div className="mt-4 border-t border-line pt-3">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-ink-soft">
                  Editing this snapshot
                </h3>
                <div className="mt-2 max-w-2xl">
                  <RefusalNotice outcome={refusal} action="Edit frozen forecast" />
                </div>
              </div>
            </Panel>
          );
        })
      )}

      <Panel
        title="Why a launch missed"
        note="A closed taxonomy of causes. An attribution recorded by an operator, never a causal inference."
      >
        {varianceGroups.length === 0 ? (
          <>
            <EmptyState
              title="No variance causes are recorded against a frozen forecast."
              detail="A cause is attached to a snapshot after the fact, from the list below. Nothing is inferred: no cause is ever assigned by this product."
            />
            <div className="mt-3 flex flex-wrap gap-1.5">
              {(Object.keys(VARIANCE_CAUSE_LABEL) as VarianceCause[]).map((cause) => (
                <Pill key={cause}>{VARIANCE_CAUSE_LABEL[cause]}</Pill>
              ))}
            </div>
          </>
        ) : (
          <MetricRow>
            {varianceGroups.map((group) => (
              <Metric key={group.cause} label={group.label} value={fmt.integer(group.count)} />
            ))}
          </MetricRow>
        )}
      </Panel>

      <Panel
        title="Experiment log"
        note="Each launch as a killable hypothesis: a claim, a deadline, a loss limit, and a decision."
      >
        {experimentRows.length === 0 ? (
          <EmptyState
            title="No experiments are recorded in this workspace."
            detail="An experiment is declared before a launch, with the loss limit that will end it. Declaring one afterwards is a story, not an experiment."
          />
        ) : (
          <table className="w-full border-collapse text-[12px]">
            <thead>
              <tr>
                <th scope="col" className="border-b border-line px-3 py-1.5 text-left font-semibold text-ink-soft">Hypothesis</th>
                <th scope="col" className="border-b border-line px-3 py-1.5 text-left font-semibold text-ink-soft">Deadline</th>
                <th scope="col" className="border-b border-line px-3 py-1.5 text-right font-semibold text-ink-soft">Loss limit</th>
                <th scope="col" className="border-b border-line px-3 py-1.5 text-left font-semibold text-ink-soft">Decision</th>
                <th scope="col" className="border-b border-line px-3 py-1.5 text-left font-semibold text-ink-soft">Outcome</th>
              </tr>
            </thead>
            <tbody>
              {experimentRows.map((row) => (
                <tr key={row.experiment.id} className="border-b border-line last:border-b-0">
                  <td className="px-3 py-1.5">{row.experiment.hypothesis}</td>
                  <td className="px-3 py-1.5 text-ink-soft">
                    {fmt.date(row.experiment.deadline)}
                    {row.deadlinePassed && row.open && (
                      <Badge tone="warn" title="Past its deadline with no decision recorded.">
                        overdue
                      </Badge>
                    )}
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{fmt.money(row.experiment.lossLimit)}</td>
                  <td className="px-3 py-1.5">
                    <StatusDot tone={DECISION_TONE[row.experiment.decision]} label={row.decisionLabel} />
                  </td>
                  <td className="px-3 py-1.5 text-ink-soft">{row.experiment.outcomeNote ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="mt-3 max-w-3xl text-[11px] leading-4 text-ink-soft">
          No causal claim is made here. There is no control group and no counterfactual, so a
          &ldquo;kill&rdquo; records that the operator stopped spending against a loss limit they set
          in advance — not that the hypothesis was disproved.
        </p>
      </Panel>
    </Page>
  );
}
