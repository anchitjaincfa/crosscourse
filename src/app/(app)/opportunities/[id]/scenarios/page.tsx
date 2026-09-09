/**
 * /opportunities/[id]/scenarios — the three named assumption sets, side by side.
 *
 * Two questions only: WHICH INPUTS DIFFER, and WHAT THAT DOES TO THE INTERVAL.
 * The three reported numbers stay separate in every column; a scenario that
 * looks better on the median and worse on peak working capital must be readable
 * as exactly that, which is impossible once anything is blended.
 *
 * A better-evidenced set NARROWS its intervals. It does not move a median on its
 * own, and this page never suggests it does.
 */
import Link from "next/link";
import { notFound } from "next/navigation";
import { ScopeLabel } from "@/components/ScopeLabel";
import {
  Badge,
  EvidenceChip,
  IntervalBar,
  KeyValue,
  Page,
  Panel,
  ProvenanceNote,
  RefusalNotice,
  Section,
  fmt,
} from "@/components/ui";
import { asId } from "@/contracts";
import { loadOpportunityScenarios, type ScenarioColumn } from "@/composition/opportunity";
import { getAuthContext } from "@/server/auth/context";
import { FrozenSetAttempt } from "./FrozenSetAttempt";

export const dynamic = "force-dynamic";

export default async function ScenariosPage({
  params,
}: {
  readonly params: Promise<{ readonly id: string }>;
}) {
  const { id } = await params;
  const ctx = await getAuthContext();
  const view = await loadOpportunityScenarios(ctx, asId<"Opportunity">(id));
  if (view === null) notFound();

  return (
    <Page
      title={`Assumption sets — ${view.title}`}
      subtitle="Three named, versioned bundles of declared assumptions, compared on the same seed and the same draw count."
      breadcrumb={[
        { label: "Crosscourse", href: "/" },
        { label: "Opportunities", href: "/opportunities" },
        { label: view.title, href: `/opportunities/${view.id}` },
        { label: "Scenarios" },
      ]}
      actions={
        <Link
          href={`/opportunities/${view.id}`}
          className="rounded-sm border border-line px-2 py-1 text-[12px] hover:border-accent hover:text-accent"
        >
          Back to the decision
        </Link>
      }
      notice={
        <>
          <ScopeLabel kind="simulated" />
          <ScopeLabel kind="forecast" />
        </>
      }
    >
      <Panel
        title="Reading this comparison"
        note={`${view.stageLabel} · ranking key: ${view.rankingKeyLabel} · as of ${view.asOf} · ${fmt.integer(view.draws)} draws · seed ${view.seed}`}
      >
        <ul className="flex flex-col gap-1.5 text-[12px] leading-5 text-ink-soft">
          <li>{view.triadNote}</li>
          <li>
            Better evidence NARROWS an interval; it does not move a median on its own. If a column
            with grade-A inputs also has a higher median, that is the declared assumption changing,
            not the grade.
          </li>
          <li>
            Every column runs the same seed and the same draw count, so a difference between two
            columns is a difference between two declarations — never sampling noise between runs.
          </li>
        </ul>
      </Panel>

      {!view.pricing.ok && (
        <Panel title="Not priced">
          <RefusalNotice outcome={view.pricing} action="Price these scenarios" />
          <p className="mt-2 max-w-prose text-[12px] leading-5 text-ink-soft">
            The declarations below are still shown with their evidence, because the inputs and their
            grades are facts about this opportunity whether or not a rule exists to price them.
          </p>
        </Panel>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {view.columns.map((column) => (
          <ScenarioCard key={column.assumptionSetId} column={column} />
        ))}
      </div>

      <Panel
        title="Assumption sets are immutable once a forecast has frozen them"
        note="A forecast freezes canonical input JSON, canonical rule JSON and a SHA-256 digest at commit."
      >
        <div className="flex flex-col gap-3">
          <p className="max-w-prose text-[12px] leading-5 text-ink-soft">
            {view.frozenBy.length === 0
              ? "No committed opportunity has frozen these sets yet."
              : `These sets are frozen by ${view.frozenBy.length} committed opportunit${view.frozenBy.length === 1 ? "y" : "ies"}. Editing one would silently reprice a decision that has already been taken, so the write is refused rather than applied.`}{" "}
            Try it — the refusal is the product behaviour, not an error page.
          </p>
          <div className="flex flex-wrap gap-4">
            {view.columns.map((column) => (
              <FrozenSetAttempt
                key={column.assumptionSetId}
                assumptionSetId={column.assumptionSetId}
                name={column.name}
              />
            ))}
          </div>
        </div>
      </Panel>
    </Page>
  );
}

function ScenarioCard({ column }: { readonly column: ScenarioColumn }) {
  return (
    <Panel
      title={
        <span className="flex items-center gap-2">
          {column.name}
          {column.selected && <Badge tone="accent">This opportunity</Badge>}
        </span>
      }
      note={column.notes ?? undefined}
    >
      <div className="flex flex-col gap-3">
        {column.refusalDetail !== null && (
          <p className="rounded border border-bad bg-bad/5 px-2 py-1.5 text-[11px] leading-4">
            {column.refusalDetail}
          </p>
        )}

        <KeyValue
          rows={[
            {
              label: "Ranking key",
              value: column.rankingValue === null ? "—" : fmt.money(column.rankingValue),
            },
            {
              label: "P(loss)",
              value:
                column.lossProbabilityPpm === null
                  ? "—"
                  : fmt.probabilityFromPpm(column.lossProbabilityPpm),
            },
            {
              label: "P90 peak working capital",
              value:
                column.peakWorkingCapitalP90 === null
                  ? "—"
                  : fmt.money(column.peakWorkingCapitalP90),
            },
            {
              label: "Break-even",
              value: column.breakEvenMonth === null ? "—" : fmt.months(column.breakEvenMonth + 1),
            },
            {
              label: "Widest input grade",
              value: column.widestGrade,
              note: "Explains the width. It never sets it.",
            },
          ]}
        />

        {column.contributionP10 !== null &&
          column.contributionP50 !== null &&
          column.contributionP90 !== null && (
            <IntervalBar
              p10={column.contributionP10}
              p50={column.contributionP50}
              p90={column.contributionP90}
              label="Contribution interval"
            />
          )}

        <Section
          heading={
            column.selected
              ? "Inputs"
              : `Inputs — ${column.differingInputIds.length} differ from the selected set`
          }
        >
          <ul className="flex flex-col gap-2">
            {column.inputs.map((input) => {
              const differs = column.differingInputIds.includes(input.id);
              return (
                <li
                  key={input.id}
                  className={`rounded border px-2 py-1.5 ${differs && !column.selected ? "border-accent" : "border-line"}`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium">{input.label}</p>
                      <p className="font-mono text-[11px] text-ink-soft">{input.description}</p>
                    </div>
                    <EvidenceChip
                      grade={input.grade}
                      inputLabel={input.label}
                      widthMechanism={input.widthMechanism}
                    />
                  </div>
                  {differs && !column.selected && (
                    <p className="mt-1 text-[10px] uppercase tracking-wider text-accent">
                      Differs from the selected set
                    </p>
                  )}
                  <ProvenanceNote provenance={input.provenance} compact />
                </li>
              );
            })}
          </ul>
        </Section>
      </div>
    </Panel>
  );
}
