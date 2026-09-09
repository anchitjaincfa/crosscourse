/**
 * /studio/[editionId] — one edition, end to end.
 *
 * Four things live on this page and each one is here for a reason:
 *
 *  1. The stage timeline, so an operator can see what is blocked and what is next.
 *  2. The quality checks — only the computable ones exist, and each one's LIMIT
 *     is rendered with it. The keyword scan warns; it never blocks.
 *  3. Tier × channel, because production tier and distribution channel are ONE
 *     decision: a channel can reject a tier outright.
 *  4. Launch readiness, which refuses while any gate is blocked or any measured
 *     quality check is `fail` or `pending`, and says exactly what would unblock it.
 */
import { notFound } from "next/navigation";
import {
  FORBIDDEN_CLAIMS_SCOPE_NOTE,
  PIPELINE_STAGES,
  QUALITY_CHECK_LABEL,
  REFUSAL_REASONS,
  RIGHT_LABEL,
  STAGE_LABEL,
  TIER_LABEL,
  type QualityCheckResult,
  type RefusalReasonCode,
} from "@/contracts";
import { getAuthContext } from "@/server/auth/context";
import {
  PAYBACK_SOURCE_NOTE,
  PROSPECT_NOT_ASSESSED_NOTE,
  SIGNOFF_SEAM_NOTE,
  loadEditionStudio,
  studioRepositories,
  type EligibilityCell,
  type StudioQualityCheck,
} from "@/composition/studio";
import { ScopeLabel } from "@/components/ScopeLabel";
import {
  Badge,
  GateList,
  KeyValue,
  Metric,
  MetricRow,
  Page,
  Panel,
  Pill,
  RefusalNotice,
  RuleSourceNote,
  Section,
  StatusDot,
  fmt,
  type Tone,
} from "@/components/ui";
import { advanceStageAction } from "../actions";

export const dynamic = "force-dynamic";

const STATUS_TONE: Record<string, Tone> = {
  not_started: "neutral",
  in_progress: "accent",
  blocked: "bad",
  done: "good",
};

const CHECK_TONE: Record<QualityCheckResult["status"], Tone> = {
  pass: "good",
  warn: "warn",
  fail: "bad",
  pending: "warn",
};

const isRefusalCode = (v: string): v is RefusalReasonCode => v in REFUSAL_REASONS;

export default async function EditionStudioPage({
  params,
  searchParams,
}: {
  params: Promise<{ editionId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { editionId } = await params;
  const query = await searchParams;
  const ctx = await getAuthContext();
  const repos = studioRepositories(ctx);
  const studio = await loadEditionStudio(ctx, repos, editionId);
  if (studio === null) notFound();

  const refusedRaw = typeof query.refused === "string" ? query.refused : undefined;
  const refused = refusedRaw !== undefined && isRefusalCode(refusedRaw) ? refusedRaw : null;
  const advanced = typeof query.advanced === "string" ? query.advanced : undefined;
  const noChange = typeof query.nochange === "string" ? query.nochange : undefined;

  const { row, readiness, quality, eligibility } = studio;
  const breachByStage = new Map(studio.row.breaches.map((b) => [b.stageId, b]));
  const nextActionableId = row.nextActionable?.id;

  return (
    <Page
      title={row.title}
      subtitle={
        <>
          {row.courseTitle} · {row.localeName}. Production tier and distribution channel are one
          coupled decision; the matrix below shows which pairs this edition may actually use.
        </>
      }
      breadcrumb={[{ label: "Studio", href: "/studio" }, { label: row.title }]}
      actions={
        <>
          <Badge tone="neutral">{row.tierLabel}</Badge>
          <Badge tone="neutral">{row.channelLabel}</Badge>
          <Badge tone={row.status === "launched" ? "good" : "neutral"}>{fmt.humanize(row.status)}</Badge>
        </>
      }
      notice={
        <>
          <ScopeLabel kind="simulated" />
          {refused !== null && (
            <RefusalNotice outcome={{ ok: false, refusedBecause: refused }} action="Advance production stage" />
          )}
          {advanced !== undefined && (
            <p className="rounded border border-good px-3 py-2 text-[12px]">
              Stage <span className="font-mono">{advanced}</span> was advanced.
            </p>
          )}
          {noChange !== undefined && (
            <p className="rounded border border-line px-3 py-2 text-[12px] text-ink-soft">
              Stage <span className="font-mono">{noChange}</span> has nowhere to advance to from its
              current state. That is a state, not a refusal.
            </p>
          )}
        </>
      }
    >
      {/* ------------------------------------------------ launch readiness */}
      <Panel
        title="Launch readiness"
        note="Launch is refused while any feasibility gate is blocked or any measured quality check is failing or pending. Pending counts: an unsigned edition is an unreviewed one, not a passing one."
      >
        {readiness.readiness.ready ? (
          <p className="rounded border border-good bg-good/5 px-3 py-2 text-[12px]">
            <span className="font-semibold">Ready to launch.</span> Every gate passes and every
            measured quality check is clean.
            {readiness.unmeasuredCount > 0 && (
              <>
                {" "}
                {fmt.integer(readiness.unmeasuredCount)} check(s) could not be measured and are
                therefore unanswered rather than passed — see below.
              </>
            )}
          </p>
        ) : (
          <div className="rounded border border-bad bg-bad/5 px-3 py-2">
            <p className="flex flex-wrap items-center gap-2 text-[12px] font-semibold">
              <span className="rounded-sm border border-bad px-1.5 py-px text-[10px] uppercase tracking-wider text-bad">
                Refused
              </span>
              <span>Launch</span>
              <span className="font-mono text-[11px] font-normal text-ink-soft">
                {readiness.readiness.reasonCode ?? "GATE_BLOCKED"}
              </span>
            </p>
            <p className="mt-1 text-[12px] text-ink-soft">{readiness.readiness.reason}</p>
            <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-[12px]">
              {readiness.readiness.blockers.map((blocker) => (
                <li key={blocker}>{blocker}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-3">
          {readiness.notAssessed ? (
            <p className="rounded border border-line px-3 py-2 text-[12px] text-ink-soft">
              {PROSPECT_NOT_ASSESSED_NOTE}
            </p>
          ) : (
            <GateList results={readiness.report.results} stage="committed" />
          )}
        </div>

        <p className="mt-3 text-[11px] text-ink-soft">{PAYBACK_SOURCE_NOTE}</p>
        {readiness.shelfLifeMonths !== undefined && (
          <p className="mt-1 text-[11px] text-ink-soft">
            Shelf life for this source: {fmt.months(readiness.shelfLifeMonths)} half-life against a{" "}
            {fmt.months(readiness.paybackMonths)} payback window.
          </p>
        )}
      </Panel>

      {/* ------------------------------------------------ tier × channel */}
      <Panel
        title="Tier × channel eligibility"
        note="One decision, not two. A channel can reject a production tier outright — the Udemy Subscriptions Programme requires fully localized materials and a fluent instructor, so a subtitle or AI-dub edition is not eligible there while Hotmart's marketplace accepts every tier."
      >
        <div className="min-w-0 overflow-x-auto">
          <table className="w-full min-w-max border-collapse text-[12px]">
            <caption className="pb-2 text-left text-[11px] text-ink-soft">
              Eligibility as of {fmt.date(eligibility.asOf)}. A channel with no rule on file is NOT
              eligible: &ldquo;we have no idea&rdquo; and &ldquo;yes&rdquo; are different answers and
              only one of them may let an edition launch.
            </caption>
            <thead>
              <tr>
                <th scope="col" className="border-b border-line px-3 py-1.5 text-left font-semibold text-ink-soft">
                  Production tier
                </th>
                {eligibility.channels.map((channel) => (
                  <th
                    key={channel}
                    scope="col"
                    className="border-b border-line px-3 py-1.5 text-left font-semibold text-ink-soft"
                  >
                    {eligibility.cells.find((c) => c.channel === channel)?.channelLabel ?? channel}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {eligibility.tiers.map((tier) => (
                <tr key={tier} className="border-b border-line last:border-b-0">
                  <th scope="row" className="px-3 py-1.5 text-left font-medium">
                    {TIER_LABEL[tier]}
                    {tier === studio.edition.tier && (
                      <span className="ml-2 text-[11px] text-accent">current tier</span>
                    )}
                  </th>
                  {eligibility.channels.map((channel) => {
                    const cell = eligibility.cells.find(
                      (c) => c.tier === tier && c.channel === channel,
                    );
                    return (
                      <td
                        key={`${tier}-${channel}`}
                        className={`px-3 py-1.5 align-top ${cell?.current === true ? "bg-accent-soft" : ""}`}
                      >
                        <EligibilityMark cell={cell} />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-2">
          <Section
            heading="This edition's pair"
            description={`${eligibility.current.tierLabel} into ${eligibility.current.channelLabel}.`}
          >
            <p
              className={`rounded border px-3 py-2 text-[12px] ${
                eligibility.current.eligible ? "border-good" : "border-bad bg-bad/5"
              }`}
            >
              <span className="font-mono text-[11px]">{eligibility.current.reasonCode}</span>{" "}
              {eligibility.current.reason}
            </p>
            {eligibility.current.requirements.length > 0 && (
              <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-[12px] text-ink-soft">
                {eligibility.current.requirements.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            )}
          </Section>

          <Section
            heading="Where these rules come from"
            description="An unverified or inferred row says so on its face. Presenting an uncertain rule as authority is how a channel decision becomes a false promise."
          >
            <div className="flex flex-col gap-2">
              {eligibility.rules.map((r) =>
                r.rule === undefined ? (
                  <p key={r.channel} className="rounded border border-line px-2.5 py-1.5 text-[11px] text-ink-soft">
                    <span className="font-medium">{r.channelLabel}:</span> no eligibility rule on
                    file. Quoting and commit decisions fail closed here.
                  </p>
                ) : (
                  <div key={r.channel}>
                    <p className="text-[11px] font-medium">{r.channelLabel}</p>
                    <RuleSourceNote source={r.rule.source} />
                  </div>
                ),
              )}
            </div>
          </Section>
        </div>
      </Panel>

      {/* ------------------------------------------------ quality checks */}
      <Panel
        title="Quality checks"
        note="Only computable checks exist. Semantic drift and cultural adequacy were deleted in review as unmeasurable from metadata; the bar for those is a named native reviewer's sign-off, which is a human gate."
      >
        <div className="flex flex-col gap-3">
          {quality.checks.map((check) => (
            <QualityRow key={check.kind} check={check} />
          ))}
        </div>

        {quality.unmeasured.length > 0 && (
          <div className="mt-4 border-t border-line pt-3">
            <Section
              heading="Not measured"
              description="These are unanswered questions, not passes. They are excluded from launch readiness, and readiness says how many there are."
            >
              <ul className="flex flex-col gap-2">
                {quality.unmeasured.map((u) => (
                  <li key={u.kind} className="rounded border border-dashed border-line px-3 py-2">
                    <p className="text-[12px] font-medium">{u.label}</p>
                    <p className="mt-0.5 text-[12px] text-ink-soft">{u.reason}</p>
                  </li>
                ))}
              </ul>
            </Section>
          </div>
        )}

        <p className="mt-3 text-[11px] text-ink-soft">{SIGNOFF_SEAM_NOTE}</p>
      </Panel>

      {/* ------------------------------------------------ stage timeline */}
      <Panel
        title="Stage timeline"
        note={`Thirteen frozen pipeline stages, in canonical order. As of ${fmt.date(studio.asOf.slice(0, 10))}.`}
      >
        <MetricRow>
          <Metric
            label="Next actionable stage"
            value={row.nextActionable === undefined ? "—" : STAGE_LABEL[row.nextActionable.kind]}
            sublabel="The earliest stage that is neither done nor blocked. A blocked stage is skipped: the board should point at work."
            tone="accent"
          />
          <Metric
            label="Blocked stages"
            value={fmt.integer(row.blocked.length)}
            tone={row.blocked.length > 0 ? "bad" : "good"}
            sublabel={
              row.blocked.length === 0
                ? "Nothing is waiting on a decision."
                : row.blocked.map((s) => STAGE_LABEL[s.kind]).join(", ")
            }
          />
          <Metric
            label="Spent on this edition"
            value={fmt.hours(studio.studioHours)}
            sublabel={`${fmt.money(studio.cost)} across ${fmt.integer(studio.rollup.length)} worked stage(s).`}
          />
        </MetricRow>

        <ol className="mt-4 flex flex-col gap-1.5">
          {PIPELINE_STAGES.map((kind) => {
            const stage = studio.stages.find((s) => s.kind === kind);
            if (stage === undefined) return null;
            const breach = breachByStage.get(stage.id);
            const isNext = stage.id === nextActionableId;
            return (
              <li
                key={stage.id}
                className={[
                  "rounded border px-3 py-2",
                  stage.status === "blocked"
                    ? "border-bad bg-bad/5"
                    : isNext
                      ? "border-accent"
                      : "border-line",
                ].join(" ")}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusDot tone={STATUS_TONE[stage.status] ?? "neutral"} label={fmt.humanize(stage.status)} />
                    <span className="text-[13px] font-medium">{STAGE_LABEL[stage.kind]}</span>
                    {isNext && <Pill tone="accent">next actionable</Pill>}
                    {breach !== undefined && (
                      <Badge tone="bad">
                        SLA +{fmt.integer(breach.overdueDays)}d{breach.open ? " open" : ""}
                      </Badge>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] tabular-nums text-ink-soft">
                    <span>{stage.ownerName ?? "unassigned"}</span>
                    <span>{fmt.hours(stage.studioHours)}</span>
                    <span>{fmt.money(stage.cost)}</span>
                    <span>SLA {stage.slaDays}d</span>
                  </div>
                </div>
                {stage.note !== undefined && (
                  <p className="mt-1 text-[12px] text-ink-soft">{stage.note}</p>
                )}
                {isNext && (
                  <form action={advanceStageAction} className="mt-2">
                    <input type="hidden" name="editionId" value={studio.edition.id} />
                    <input type="hidden" name="stageId" value={stage.id} />
                    <button
                      type="submit"
                      className="rounded border border-accent px-2.5 py-1 text-[12px] text-accent hover:bg-accent-soft"
                    >
                      {stage.status === "not_started" ? "Start this stage" : "Mark this stage done"}
                    </button>
                    {!repos.writable && (
                      <span className="ml-2 text-[11px] text-ink-soft">
                        This deployment has no database configured. The write will be refused out
                        loud, not dropped.
                      </span>
                    )}
                  </form>
                )}
              </li>
            );
          })}
        </ol>
      </Panel>

      {/* ------------------------------------------------ record detail */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel title="Edition record">
          <KeyValue
            rows={[
              { label: "Edition id", value: <span className="font-mono">{studio.edition.id}</span> },
              { label: "Source course", value: row.courseTitle },
              { label: "Locale", value: `${row.localeName} (${row.locale})` },
              { label: "Production tier", value: row.tierLabel },
              { label: "Distribution channel", value: row.channelLabel },
              { label: "Edition status", value: fmt.humanize(row.status) },
              { label: "Opportunity stage", value: fmt.humanize(row.opportunityStage) },
              { label: "Source version", value: <span className="font-mono">{studio.edition.sourceVersion}</span> },
              {
                label: "Script expansion",
                value:
                  studio.market === undefined ? "—" : `${studio.market.expansionFactor.toFixed(2)}×`,
                note: "A declared house assumption for this locale, not a measurement.",
              },
            ]}
          />
        </Panel>

        <Panel
          title="Rights and clearance on file"
          note="Declarations, not conclusions. This surface records what the operator declared; it adjudicates nothing."
        >
          <ScopeLabel kind="rights" compact />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {studio.rights.length === 0 ? (
              <span className="text-[12px] text-ink-soft">No declarations recorded.</span>
            ) : (
              studio.rights.map((r) => (
                <Pill
                  key={r.id}
                  tone={r.state === "granted" ? "good" : r.state === "refused" ? "bad" : "warn"}
                  title={`${r.territory} · ${fmt.dateRange(r.termFrom, r.termTo)}`}
                >
                  {RIGHT_LABEL[r.right]}: {fmt.humanize(r.state)}
                </Pill>
              ))
            )}
          </div>
          <div className="mt-3">
            <KeyValue
              rows={[
                {
                  label: "Third-party source assets",
                  value: fmt.integer(studio.sourceAssets.length),
                },
                {
                  label: "Clearance decisions recorded",
                  value: fmt.integer(studio.clearances.length),
                },
                {
                  label: "Synthetic-voice consent",
                  value:
                    studio.voiceConsent === null
                      ? "Not recorded"
                      : `${fmt.humanize(studio.voiceConsent.state)} — ${studio.voiceConsent.subjectName}`,
                },
                {
                  label: "Named reviewer sign-off",
                  value: studio.signoffReviewerName ?? "None on file",
                },
              ]}
            />
          </div>
        </Panel>
      </div>

      <Panel
        title="Hours and cost by stage"
        note="Summed as integer minor units. Stages with no work recorded are omitted rather than shown as zero."
      >
        <div className="min-w-0 overflow-x-auto">
          <table className="w-full min-w-max border-collapse text-[12px]">
            <thead>
              <tr>
                <th scope="col" className="border-b border-line px-3 py-1.5 text-left font-semibold text-ink-soft">
                  Stage
                </th>
                <th scope="col" className="border-b border-line px-3 py-1.5 text-right font-semibold text-ink-soft">
                  Studio hours
                </th>
                <th scope="col" className="border-b border-line px-3 py-1.5 text-right font-semibold text-ink-soft">
                  Cost
                </th>
              </tr>
            </thead>
            <tbody>
              {studio.rollup.map((r) => (
                <tr key={r.kind} className="border-b border-line last:border-b-0">
                  <td className="px-3 py-1.5">{STAGE_LABEL[r.kind]}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{fmt.hours(r.studioHours)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{fmt.money(r.cost)}</td>
                </tr>
              ))}
              <tr className="border-t border-line font-semibold">
                <td className="px-3 py-1.5">Total</td>
                <td className="px-3 py-1.5 text-right tabular-nums">{fmt.hours(studio.studioHours)}</td>
                <td className="px-3 py-1.5 text-right tabular-nums">{fmt.money(studio.cost)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Panel>
    </Page>
  );
}

/** One cell of the tier × channel grid. Eligibility is never colour alone. */
function EligibilityMark({ cell }: { readonly cell: EligibilityCell | undefined }) {
  if (cell === undefined) return <span className="text-ink-soft">—</span>;
  return (
    <span className="flex flex-col gap-0.5">
      <StatusDot tone={cell.eligible ? "good" : "bad"} label={cell.eligible ? "Eligible" : "Not eligible"} />
      <span className="font-mono text-[10px] text-ink-soft">{cell.reasonCode}</span>
      {cell.current && <span className="text-[10px] font-semibold text-accent">this edition</span>}
    </span>
  );
}

/** One quality check, with the thing that makes it honest: its own limit. */
function QualityRow({ check }: { readonly check: StudioQualityCheck }) {
  const { result } = check;
  const tone = CHECK_TONE[result.status];
  return (
    <article
      className={[
        "rounded border px-3 py-2",
        result.status === "fail" ? "border-bad bg-bad/5" : "border-line",
      ].join(" ")}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <StatusDot tone={tone} label={fmt.humanize(result.status)} />
          <span className="text-[13px] font-medium">{QUALITY_CHECK_LABEL[check.kind]}</span>
          {check.advisoryOnly && (
            <Badge tone="warn" title="This check warns. It has no authority to block a launch.">
              advisory only
            </Badge>
          )}
        </div>
        {result.measured !== undefined && (
          <span className="font-mono text-[11px] tabular-nums text-ink-soft">
            measured {fmt.decimal(result.measured, 3)}
            {result.threshold !== undefined && ` · threshold ${fmt.decimal(result.threshold, 3)}`}
          </span>
        )}
      </div>

      <p className="mt-1 text-[12px]">{result.detail}</p>
      <p className="mt-1 text-[11px] text-ink-soft">{check.inputNote}</p>

      {result.findings.length > 0 && (
        <ul className="mt-1.5 flex list-disc flex-col gap-0.5 pl-5 font-mono text-[11px] text-ink-soft">
          {result.findings.slice(0, 8).map((f) => (
            <li key={f}>{f}</li>
          ))}
          {result.findings.length > 8 && (
            <li className="list-none text-ink-soft">
              …and {fmt.integer(result.findings.length - 8)} more.
            </li>
          )}
        </ul>
      )}

      {check.kind === "forbidden_claims_keyword" ? (
        <div className="mt-2">
          <ScopeLabel kind="keyword" />
          <p className="mt-1 text-[11px] text-ink-soft">{FORBIDDEN_CLAIMS_SCOPE_NOTE}</p>
        </div>
      ) : (
        <p className="mt-1.5 rounded border border-line px-2.5 py-1.5 text-[11px] leading-4 text-ink-soft">
          {check.scopeNote}
        </p>
      )}
    </article>
  );
}
