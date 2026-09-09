/**
 * /opportunities/[id] — the whole decision on one page.
 *
 * Order of the page is the order of the decision: can it be priced at all, what
 * are the three numbers, what can stop it, is the demand real, and who gets paid
 * out of what. Every figure is built in `src/composition/opportunity`; this file
 * arranges them and adds no arithmetic of its own.
 */
import Link from "next/link";
import { notFound } from "next/navigation";
import { ScopeLabel } from "@/components/ScopeLabel";
import {
  Badge,
  CashCurve,
  EvidenceChip,
  ForecastTriad,
  GateList,
  IntervalBar,
  KeyValue,
  Page,
  Panel,
  Pill,
  ProvenanceNote,
  RefusalNotice,
  RuleSourceNote,
  Section,
  StatusDot,
  Tornado,
  WaterfallBars,
  fmt,
} from "@/components/ui";
import { asId, GATE_LABEL, GATE_QUESTION } from "@/contracts";
import {
  loadOpportunityDetail,
  type EvidenceInputView,
  type OpportunityDetailView,
} from "@/composition/opportunity";
import { getAuthContext } from "@/server/auth/context";
import { CostTable } from "./CostTable";
import { OpportunityActions } from "./OpportunityActions";

export const dynamic = "force-dynamic";

export default async function OpportunityDetailPage({
  params,
}: {
  readonly params: Promise<{ readonly id: string }>;
}) {
  const { id } = await params;
  const ctx = await getAuthContext();
  const view = await loadOpportunityDetail(ctx, asId<"Opportunity">(id));
  if (view === null) notFound();

  return (
    <Page
      title={view.title}
      subtitle={
        <>
          {view.courseTitle} · {view.instructor} · {view.localeName} ({view.locale}) · territory{" "}
          {view.territory}
        </>
      }
      breadcrumb={[
        { label: "Crosscourse", href: "/" },
        { label: "Opportunities", href: "/opportunities" },
        { label: view.title },
      ]}
      actions={
        <Link
          href={`/opportunities/${view.id}/scenarios`}
          className="rounded-sm border border-line px-2 py-1 text-[12px] hover:border-accent hover:text-accent"
        >
          Compare assumption sets
        </Link>
      }
      notice={
        <>
          <ScopeLabel kind="simulated" />
          <ScopeLabel kind="forecast" />
        </>
      }
    >
      <Header view={view} />
      <Pricing view={view} />
      <Forecast view={view} />
      <Gates view={view} />
      <Demand view={view} />
      <UnitEconomics view={view} />
      <Inputs view={view} />
      <Panel title="Actions" note="Commit and archive both go through the repository layer.">
        <OpportunityActions id={view.id} stage={view.stage} writable={view.writable} />
      </Panel>
    </Page>
  );
}

/* -------------------------------------------------------------------- header */

function Header({ view }: { readonly view: OpportunityDetailView }) {
  return (
    <Panel
      title="The pairing"
      note="Production tier and distribution channel are one coupled decision, not two."
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={view.stage === "committed" ? "accent" : "neutral"}>{view.stageLabel}</Badge>
          {view.tierLabel === null ? (
            <Pill>No edition recorded yet</Pill>
          ) : (
            <>
              <Pill tone="accent">{view.tierLabel}</Pill>
              <span className="text-[12px] text-ink-soft">×</span>
              <Pill tone="accent">{view.channelLabel}</Pill>
              {view.editionStatus !== null && <Badge>{fmt.humanize(view.editionStatus)}</Badge>}
            </>
          )}
        </div>
        <p className="max-w-prose text-[12px] leading-5 text-ink-soft">{view.couplingNote}</p>
        <KeyValue
          columns={2}
          rows={[
            { label: "Assumption set", value: view.assumptionSetName },
            { label: "Forecast as of", value: fmt.date(view.asOf) },
            { label: "Draws", value: fmt.integer(view.draws), note: `seed ${view.seed}` },
            { label: "Ranking key", value: view.rankingKeyLabel },
          ]}
        />
      </div>
    </Panel>
  );
}

/* ------------------------------------------------------------------- pricing */

function Pricing({ view }: { readonly view: OpportunityDetailView }) {
  return (
    <Panel
      title="Settlement basis"
      note="A forecast turns an order into an operator receipt, so it must be priced against one resolved rule."
    >
      {view.pricing.ok ? (
        <div className="flex flex-col gap-2">
          <p className="font-mono text-[11px] text-ink-soft">{view.pricingSummary}</p>
          {view.pricing.value.channelAssumed && (
            <p className="text-[12px] text-warn">
              This opportunity has no edition yet, so no channel is recorded. The Hotmart
              marketplace basis is ASSUMED here — it is the only platform with a settlement rule on
              file — and the assumption moves with the tier/channel decision.
            </p>
          )}
          <RuleSourceNote source={view.pricing.value.rule.source} />
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <RefusalNotice outcome={view.pricing} action="Price this opportunity" />
          <p className="max-w-prose text-[12px] leading-5 text-ink-soft">
            Quoting FAILS CLOSED. Nothing was substituted: applying another territory&apos;s fee
            schedule would produce a confident number that is simply wrong, and it would be
            invisible on this page. Everything below that does not depend on a price is still shown.
          </p>
        </div>
      )}
    </Panel>
  );
}

/* ------------------------------------------------------------------ forecast */

function Forecast({ view }: { readonly view: OpportunityDetailView }) {
  if (view.forecast === null) {
    return (
      <Panel title="Forecast">
        {view.forecastRefusal === null ? (
          <p className="text-[12px] text-ink-soft">
            No forecast is produced for an archived opportunity.
          </p>
        ) : (
          <RefusalNotice outcome={view.forecastRefusal} action="Run the forecast" />
        )}
      </Panel>
    );
  }

  const result = view.forecast.result;
  return (
    <>
      <Panel title="The three numbers" note={view.triadNote}>
        <div className="flex flex-col gap-4">
          <ForecastTriad result={result} stage={result.stage} showInterval={false} />
          <Section
            heading="Twelve-month contribution interval"
            description="Not normalised to its own extent: a wide interval looks wide, and one that crosses zero visibly contains a loss."
          >
            <IntervalBar
              p10={result.contributionP10}
              p50={result.contributionP50}
              p90={result.contributionP90}
              label="Contribution, P10 – P50 – P90"
            />
          </Section>
        </div>
      </Panel>

      <Panel
        title="Cash"
        note="Peak working capital is the trough of this curve. Profitable eventually and fundable now are different questions."
      >
        <CashCurve monthly={view.monthly} />
      </Panel>

      <Panel
        title="One-at-a-time sensitivity"
        note="Everything held at its centre, one input moved to its graded low and high. Ordered by absolute swing."
      >
        <Tornado
          bars={view.sensitivity}
          centre={view.sensitivityCentre ?? result.contributionP50}
        />
        <p className="mt-2 max-w-prose text-[11px] leading-4 text-ink-soft">
          A large swing on a weakly-graded input is a research task, not a risk: the bar is wide
          because the evidence is thin, and buying better evidence narrows it.
        </p>
      </Panel>
    </>
  );
}

/* --------------------------------------------------------------------- gates */

function Gates({ view }: { readonly view: OpportunityDetailView }) {
  const gates = view.gates;
  const payback =
    view.paybackMonths === null
      ? "not known — the forecast could not be priced"
      : view.paybackExceedsHorizon
        ? `more than ${fmt.months(12)} (no break-even inside the horizon; ${fmt.months(view.paybackMonths)} is a lower bound)`
        : fmt.months(view.paybackMonths);

  return (
    <Panel
      title="Feasibility gates"
      note="Boolean and blocking, evaluated at commit only. No gate feeds a ranking number."
    >
      <div className="flex flex-col gap-3">
        {gates.kind === "full" && <GateList results={gates.results} stage="committed" />}

        {gates.kind === "partial" && (
          <>
            <p className="rounded border border-warn bg-warn/5 px-3 py-2 text-[12px] leading-5">
              <span className="font-semibold">
                {gates.results.length} of 6 gates assessed.
              </span>{" "}
              {gates.note}{" "}
              {gates.unassessed.map((kind) => GATE_LABEL[kind]).join(", ")} could not be decided:{" "}
              {gates.unassessed.map((kind) => GATE_QUESTION[kind]).join(" ")}
            </p>
            <GateList results={gates.results} stage="committed" />
          </>
        )}

        {gates.kind === "not_assessed" && <GateList results={[]} stage="prospect" />}
        {gates.kind === "not_assessed" && (
          <p className="text-[12px] leading-5 text-ink-soft">{gates.note}</p>
        )}
        {(gates.kind === "archived" || gates.kind === "no_edition") && (
          <p className="rounded border border-line px-3 py-2 text-[12px] leading-5 text-ink-soft">
            {gates.note}
          </p>
        )}

        <KeyValue
          rows={[
            { label: "Payback the plan needs", value: payback },
            {
              label: "Decay half-life of this content",
              value: fmt.months(view.decayHalfLifeMonths),
              note: "The shelf-life gate blocks when payback is strictly longer than this.",
            },
          ]}
        />
      </div>
    </Panel>
  );
}

/* -------------------------------------------------------------------- demand */

function Demand({ view }: { readonly view: OpportunityDetailView }) {
  const demand = view.demand;
  const trendRatio = demand.demandTrendPpm / 1_000_000;
  const trendTone = demand.demandTrendPpm >= 1_000_000 ? "good" : "bad";
  return (
    <Panel title="Demand evidence" note="Declared facts about a simulated market, with their provenance.">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={demand.gapType === "no_edition" ? "accent" : "warn"}>
            {demand.gapType === "no_edition"
              ? "No edition"
              : demand.gapType === "thin_edition"
                ? "Thin edition"
                : "Existing edition"}
          </Badge>
          <span className="text-[12px] text-ink-soft">{demand.gapLabel}</span>
        </div>

        <KeyValue
          columns={2}
          rows={[
            {
              label: "Search-demand index (corpus-relative)",
              value: fmt.decimal(demand.searchDemandIndex, 0),
              note: demand.searchDemandNote,
            },
            {
              label: "Demand trend (ratio of prior period)",
              value: (
                <span className={trendTone === "good" ? "text-good" : "text-bad"}>
                  {fmt.decimal(trendRatio, 3)}× ({fmt.percentFromPpm(demand.demandTrendPpm - 1_000_000)})
                </span>
              ),
              note: demand.demandTrendNote,
            },
            {
              label: "Native competitor count",
              value: fmt.integer(demand.nativeCompetitorCount),
              note: "Editions already published natively in this locale, declared by the operator.",
            },
            {
              label: "Learner population",
              value: fmt.count(demand.learnerPopulation),
            },
            {
              label: "Script expansion vs. English",
              value: `×${fmt.decimal(demand.expansionFactor, 2)}`,
              note: "A longer script overruns dub timing and raises the localization line.",
            },
            {
              label: "Local currency",
              value: demand.displayCurrency,
              note: demand.currencyNote,
            },
          ]}
        />

        <Section heading="Provenance">
          <div className="flex flex-col gap-1.5">
            <div>
              <p className="text-[11px] font-medium">Market facts</p>
              <ProvenanceNote provenance={demand.marketProvenance} />
            </div>
            <div>
              <p className="text-[11px] font-medium">Course facts</p>
              <ProvenanceNote provenance={demand.courseProvenance} />
            </div>
          </div>
        </Section>
      </div>
    </Panel>
  );
}

/* ------------------------------------------------------------ unit economics */

function UnitEconomics({ view }: { readonly view: OpportunityDetailView }) {
  return (
    <Panel
      title="Unit economics"
      note="Gross → platform fees → affiliate on the NET → co-producers on the post-affiliate remainder → producer residual."
    >
      <div className="flex flex-col gap-4">
        {view.waterfall === null ? (
          <p className="text-[12px] text-ink-soft">
            The settlement waterfall needs a resolved rule, so it is not drawn for an unpriced
            opportunity. The order of operations is unchanged; only the numbers are unknown.
          </p>
        ) : (
          <>
            <Section
              heading="One sale, decomposed"
              description={`At the central realised price of ${fmt.money(view.waterfall.gross)}. The affiliate is paid on the net, never the gross.`}
            >
              <WaterfallBars
                gross={view.waterfall.gross}
                platformFees={view.waterfall.platformFees}
                affiliate={view.waterfall.affiliate}
                coProducers={view.waterfall.coProducers}
                producerResidual={view.waterfall.producerResidual}
              />
            </Section>
            <KeyValue
              columns={2}
              rows={[
                { label: "Net after platform fees", value: fmt.money(view.waterfall.net) },
                {
                  label: "Operator receipt per sale",
                  value: fmt.money(view.waterfall.operatorReceipt),
                  note: "The operator is a co-producer, not the producer. This is the co-producer line.",
                },
                {
                  label: "Co-producer share assumed",
                  value: fmt.percentFromPpm(view.waterfall.coProducerPpm),
                  note: "Of the post-affiliate remainder.",
                },
                {
                  label: "Affiliate",
                  value:
                    view.waterfall.affiliatePartyId === undefined
                      ? "None declared in this locale"
                      : view.waterfall.affiliatePartyId,
                },
              ]}
            />
          </>
        )}

        <Section heading="Cost breakdown" description="Deterministic costs, in reporting-currency minor units.">
          <CostTable rows={view.costLines} />
          <p className="mt-2 text-right text-[12px] font-semibold tabular-nums">
            Total {fmt.money(view.costTotal)}
          </p>
        </Section>

        <Section
          heading="Walk-away line"
          description="The lowest co-producer share at which this edition still earns on its own central case. Below it, negotiate or walk."
        >
          {view.walkAway === null ? (
            <p className="text-[12px] text-ink-soft">
              The walk-away line is a sweep of the forecast across co-producer shares, so it needs a
              priced forecast.
            </p>
          ) : view.walkAway.neverPositive ? (
            <p className="rounded border border-bad bg-bad/5 px-3 py-2 text-[12px] leading-5">
              There is NO co-producer share at which {view.walkAway.keyLabel.toLowerCase()} is
              positive — not even 100% of the post-affiliate remainder. The deal does not work at
              this cost base; a better split cannot fix it.
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              <p className="text-[13px]">
                <span className="text-[19px] font-semibold tabular-nums">
                  {fmt.percentFromPpm(view.walkAway.minimumSharePpm ?? 0)}
                </span>{" "}
                <span className="text-ink-soft">
                  minimum co-producer share, against {fmt.percentFromPpm(view.walkAway.currentSharePpm)}{" "}
                  assumed today.
                </span>
              </p>
              <p className="max-w-prose text-[11px] leading-4 text-ink-soft">
                Resolved to the nearest {fmt.percentFromPpm(view.walkAway.resolutionPpm)} by bisection
                at {fmt.integer(view.walkAway.draws)} draws — a coarser run than the headline
                figures, stated here rather than implied. The key swept is{" "}
                {view.walkAway.keyLabel.toLowerCase()}, this stage&apos;s ranking key.
              </p>
            </div>
          )}
        </Section>
      </div>
    </Panel>
  );
}

/* -------------------------------------------------------------------- inputs */

function Inputs({ view }: { readonly view: OpportunityDetailView }) {
  const modelled = view.inputs.filter((i) => i.state !== "declared");
  const declaredOnly = view.inputs.filter((i) => i.state === "declared");
  return (
    <Panel
      title="Uncertain inputs"
      note="Each input's OWN grade set its distribution width. There is deliberately no aggregate grade — feeding one back would be circular."
    >
      <div className="flex flex-col gap-4">
        <ul className="flex flex-col gap-2">
          {modelled.map((input) => (
            <InputRow key={input.id} input={input} />
          ))}
        </ul>
        {declaredOnly.length > 0 && (
          <Section
            heading="Declared but not modelled"
            description="These inputs are on the assumption set and carry evidence, but the forecast engine has no role for them. They are shown rather than dropped, and they move nothing on this page."
          >
            <ul className="flex flex-col gap-2">
              {declaredOnly.map((input) => (
                <InputRow key={input.id} input={input} />
              ))}
            </ul>
          </Section>
        )}
      </div>
    </Panel>
  );
}

function InputRow({ input }: { readonly input: EvidenceInputView }) {
  return (
    <li className="flex flex-wrap items-start justify-between gap-2 border-b border-line pb-2 last:border-b-0">
      <div className="min-w-0">
        <p className="text-[12px] font-medium">{input.label}</p>
        <p className="font-mono text-[11px] text-ink-soft">
          {input.id} · {input.description}
        </p>
        <ProvenanceNote provenance={input.provenance} />
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <StatusDot
          tone={input.state === "modelled" ? "accent" : "neutral"}
          label={
            input.state === "modelled"
              ? "modelled"
              : input.state === "declared"
                ? "declared only"
                : "declared — no forecast ran"
          }
        />
        <EvidenceChip
          grade={input.grade}
          inputLabel={input.label}
          provenance={input.provenance}
          widthMechanism={input.widthMechanism}
        />
      </div>
    </li>
  );
}
