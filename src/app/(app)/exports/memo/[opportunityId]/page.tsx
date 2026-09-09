/**
 * The printable opportunity memo.
 *
 * One rule governs this page: every assumption appears with its provenance and
 * its source date. A memo is what someone carries into the room where the
 * decision gets made, and a number with no visible origin reads as a
 * measurement. Nothing here measured anything.
 *
 * The three forecast numbers are rendered side by side and never blended, and
 * the ranking key follows the stage — expected contribution for a prospect,
 * P50 for a committed edition. Gates are commit-only, so a prospect memo prints
 * the not-assessed note rather than an empty gate report that reads as blocked.
 */
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ScopeLabel } from "@/components/ScopeLabel";
import {
  Badge,
  ForecastTriad,
  KeyValue,
  date as fmtDate,
  instant as fmtInstant,
  humanize,
} from "@/components/ui";
import { CHANNEL_LABEL, CORPUS_VERSION, ENGINE_VERSION, TIER_LABEL, asId } from "@/contracts";
import { getAuthContext } from "@/server/auth/context";
import { buildOpportunityMemo, exportRepositories } from "@/composition/site";
import { DocSection, PrintDocument } from "../../print";
import { PrintButton } from "../../PrintButton";

export const metadata: Metadata = { title: "Opportunity memo — Crosscourse" };
export const dynamic = "force-dynamic";

const cell = "border-b border-line px-2 py-1.5 align-top text-left";
const headCell = "border-b border-line px-2 py-1.5 text-left font-semibold text-ink-soft";

export default async function MemoPage({
  params,
}: {
  params: Promise<{ opportunityId: string }>;
}) {
  const { opportunityId } = await params;
  const ctx = await getAuthContext();
  const repos = exportRepositories(ctx);

  const opportunity = await repos.opportunities.get(ctx, asId<"Opportunity">(opportunityId));
  if (opportunity === null) notFound();

  const [course, markets, editions, assumptionSet, snapshots] = await Promise.all([
    repos.catalog.getCourse(ctx, opportunity.courseId),
    repos.catalog.listMarkets(ctx),
    repos.editions.list(ctx, { opportunityId: opportunity.id }),
    repos.forecasts.getAssumptionSet(ctx, opportunity.assumptionSetId),
    repos.forecasts.listSnapshots(ctx, opportunity.id),
  ]);

  const memo = buildOpportunityMemo({
    opportunity,
    course,
    market: markets.find((m) => m.locale === opportunity.locale) ?? null,
    edition: editions[0] ?? null,
    assumptionSet,
    snapshot: snapshots[snapshots.length - 1] ?? null,
    generatedAt: new Date().toISOString(),
  });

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
      {/* ------------------------------------------------------------ header */}
      <header className="cc-keep border-b border-line pb-4">
        <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-ink-soft">
          Crosscourse · opportunity memo
        </p>
        <h1 className="mt-2 text-[22px] font-semibold leading-tight tracking-tight">{memo.title}</h1>
        <p className="mt-2 flex flex-wrap items-center gap-2 text-[12px] text-ink-soft">
          <Badge tone={memo.stage === "committed" ? "accent" : "neutral"}>{memo.stage}</Badge>
          <span>{memo.marketName}</span>
          <span aria-hidden="true">·</span>
          <span>{memo.courseTitle}</span>
          <span aria-hidden="true">·</span>
          <span>{memo.courseInstructor}</span>
        </p>
        <p className="mt-2 font-mono text-[10px] text-ink-soft">
          {memo.opportunityId} · generated {fmtInstant(memo.generatedAt)} · engine {ENGINE_VERSION}{" "}
          · corpus {CORPUS_VERSION}
        </p>
      </header>

      <div className="mt-5">
        <ScopeLabel kind="simulated" compact />
      </div>

      {/* ---------------------------------------------------------- the edition */}
      <DocSection heading="The edition">
        <KeyValue
          columns={2}
          rows={[
            { label: "Locale", value: memo.locale },
            { label: "Market", value: memo.marketName },
            { label: "Source platform", value: humanize(memo.sourcePlatform) },
            { label: "Instructor", value: memo.courseInstructor },
            {
              label: "Production tier",
              value: memo.tier === undefined ? "Not yet chosen" : TIER_LABEL[memo.tier],
              note: "Tier and channel are one coupled decision, not two.",
            },
            {
              label: "Distribution channel",
              value: memo.channel === undefined ? "Not yet chosen" : CHANNEL_LABEL[memo.channel],
            },
          ]}
        />
      </DocSection>

      {/* ------------------------------------------------------------ decision */}
      <DocSection
        heading="The decision numbers"
        note={memo.rankingKeyReason}
      >
        {memo.snapshot === undefined ? (
          <p className="text-[12px] leading-5 text-ink-soft">
            No forecast has been frozen for this opportunity, so this memo reports no contribution,
            no probability of loss and no working-capital figure. A forecast freezes at commit; an
            unfrozen number would be repriced by the next corpus edit and is not worth printing.
            The ranking key for this stage would be: <strong>{memo.rankingKeyLabel}</strong>.
          </p>
        ) : (
          <div className="flex flex-col gap-4">
            <ForecastTriad result={memo.snapshot.result} showInterval={false} idPrefix="memo" />
            <p className="text-[11px] leading-5 text-ink-soft">
              Three numbers, reported side by side and never blended. There is no risk-adjusted P50
              in this product: a median is not risk-adjusted, and combining these would hide a
              healthy median sitting on top of a cash trough.
            </p>
          </div>
        )}
      </DocSection>

      {/* --------------------------------------------------------- assumptions */}
      <DocSection
        heading="Assumptions, with provenance"
        note={
          <>
            Every input below carries where it came from and the date it was stated. Each input&rsquo;s
            own evidence grade set that input&rsquo;s own interval width — there is no aggregate
            grade for this opportunity, because feeding a summary of the inputs back into the
            inputs would be circular.
          </>
        }
      >
        {memo.assumptions.length === 0 ? (
          <p className="text-[12px] text-ink-soft">
            No assumption set is on file for this opportunity, so there is nothing to source.
          </p>
        ) : (
          <div className="min-w-0 overflow-x-auto">
            <table className="w-full min-w-max border-collapse text-[11px]">
              <caption className="pb-2 text-left text-[11px] text-ink-soft">
                Assumption set: {memo.assumptionSetName} (version {memo.assumptionSetVersion})
                {memo.assumptionSetNotes === undefined ? "" : ` — ${memo.assumptionSetNotes}`}
              </caption>
              <thead>
                <tr>
                  <th scope="col" className={headCell}>Input</th>
                  <th scope="col" className={headCell}>Central</th>
                  <th scope="col" className={headCell}>Declared band</th>
                  <th scope="col" className={headCell}>Grade</th>
                  <th scope="col" className={headCell}>What the grade did</th>
                  <th scope="col" className={headCell}>Provenance</th>
                  <th scope="col" className={headCell}>As of</th>
                </tr>
              </thead>
              <tbody>
                {memo.assumptions.map((row) => (
                  <tr key={row.inputId}>
                    <td className={cell}>
                      <span className="font-medium">{row.label}</span>
                      <span className="block font-mono text-[10px] text-ink-soft">{row.inputId}</span>
                    </td>
                    <td className={`${cell} tabular-nums`}>{row.central}</td>
                    <td className={`${cell} tabular-nums`}>{row.range}</td>
                    <td className={cell}>{row.grade}</td>
                    <td className={`${cell} max-w-[22rem] text-ink-soft`}>{row.widthEffect}</td>
                    <td className={cell}>
                      {humanize(row.provenanceKind)}
                      {row.sampleSize === undefined ? "" : ` · n = ${row.sampleSize}`}
                      {row.provenanceNote === undefined ? null : (
                        <span className="block text-[10px] text-ink-soft">{row.provenanceNote}</span>
                      )}
                      {row.sourceUrl === undefined ? null : (
                        <span className="block break-all text-[10px] text-ink-soft">
                          {row.sourceUrl}
                        </span>
                      )}
                    </td>
                    <td className={`${cell} whitespace-nowrap tabular-nums`}>
                      {fmtDate(row.sourceAsOf)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </DocSection>

      {/* --------------------------------------------------------------- gates */}
      <DocSection heading="Feasibility gates">
        <p className="text-[12px] leading-5 text-ink-soft">{memo.gateNote}</p>
      </DocSection>

      {/* ---------------------------------------------------------- provenance */}
      <DocSection
        heading="Reproducibility"
        note="A forecast that cannot be reproduced is an opinion with a decimal point."
      >
        {memo.freeze === undefined ? (
          <p className="text-[12px] text-ink-soft">
            Nothing is frozen for this opportunity yet. Committing it freezes the canonical input
            JSON and the canonical rule JSON together, under a SHA-256 digest, so a later corpus
            edit cannot silently reprice this decision.
          </p>
        ) : (
          <KeyValue
            columns={2}
            rows={[
              { label: "Snapshot", value: <span className="font-mono">{memo.freeze.snapshotId}</span> },
              { label: "Frozen at", value: fmtInstant(memo.freeze.frozenAt) },
              { label: "As of", value: fmtDate(memo.freeze.asOf) },
              { label: "Horizon end", value: fmtDate(memo.freeze.horizonEnd) },
              { label: "Seed", value: memo.freeze.seed },
              { label: "Draws", value: memo.freeze.draws },
              { label: "Engine", value: memo.freeze.engineVersion },
              { label: "Corpus", value: memo.freeze.corpusVersion },
              { label: "Rule snapshot", value: <span className="font-mono">{memo.freeze.ruleSnapshotId}</span> },
              {
                label: "Digest",
                value: <span className="font-mono break-all text-[10px]">{memo.freeze.sha256}</span>,
                note: "SHA-256 of the canonical input and rule JSON together.",
              },
            ]}
          />
        )}
      </DocSection>

      <footer className="mt-8 border-t border-line pt-3 text-[10px] leading-4 text-ink-soft">
        Crosscourse records declarations and computes economics from them. It makes no legal, tax
        or accounting determination, adjudicates no chain of title, and never transmits funds.
        Every figure in this memo derives from a simulated corpus; synthetic history cannot
        validate a model, so nothing here is a calibration or an accuracy claim.
      </footer>
    </PrintDocument>
  );
}
