/**
 * THE OPPORTUNITY VIEW MODELS.
 *
 * Everything a page renders is built here. Pages are thin on purpose: two
 * surfaces computing the same figure two different ways is the specific failure
 * this layer exists to prevent, so the list's P50 and the detail page's P50 come
 * out of one function with one seed and one draw count.
 *
 * Reads go through `repositories(ctx)` — tenant-scoped and role-filtered in the
 * only layer that touches storage. Where the repository interface exposes no
 * method for something a decision genuinely needs, this module reads the corpus
 * package directly and SAYS SO at the call site; those are listed in the branch
 * report as gaps, not smuggled in silently.
 */
import {
  CHANNEL_LABEL,
  DECAY_HALF_LIFE_MONTHS,
  GATE_KINDS,
  TIER_LABEL,
  can,
  type AssumptionSet,
  type AuthContext,
  type Channel,
  type CostInputs,
  type Course,
  type Edition,
  type EvidenceGrade,
  type FunnelInputs,
  type ISODate,
  type LocaleMarket,
  type Money,
  type Opportunity,
  type OpportunityId,
  type OpportunityStage,
  type Partner,
  type Ppm,
  type ProductionTier,
  type Provenance,
  type Repositories,
  type SensitivityBar,
  type MonthlyProjection,
  type UncertainInput,
  type VoiceConsent,
  type WriteOutcome,
} from "@/contracts";

import {
  COST_INPUTS,
  CORPUS_AS_OF,
  FUNNEL_INPUTS,
  signoffsForEdition,
  TERRITORY_BY_EDITION,
} from "@/corpus";
import { repositories, storageIsWritable } from "@/server/repositories";
import { ensureCorpusWired } from "./corpus-adapter";
import { describeInput, widthMechanismOf } from "./assumptions";
import {
  DESK_DRAWS,
  DESK_SEED,
  HORIZON_MONTHS,
  forecastOpportunity,
  walkAwayLine,
  type ForecastArgs,
  type OpportunityForecast,
  type WalkAwayLine,
} from "./forecast";
import {
  evaluateAllGates,
  evaluateForecastIndependentGates,
  gateEvaluatedAt,
  gateSummaryText,
  gateSummaryTone,
  presentGates,
  requiredPaybackMonths,
  type GateFacts,
  type GatePresentation,
} from "./gates";
import {
  DEFAULT_CO_PRODUCER_PPM,
  affiliateFor,
  describeDimensions,
  resolvePricingBasis,
  waterfallFor,
  type PricingBasis,
  type WaterfallView,
} from "./pricing";
import {
  MIXED_RANKING_NOTE,
  TRIAD_NOTE,
  defaultOrder,
  forecastStageOf,
  rankingLabelFor,
  sortValueOfMoney,
  STAGE_LABEL_TEXT,
  type ForecastStage,
} from "./ranking";

/** The refused half of a `WriteOutcome`. `RefusalNotice` renders exactly this. */
export type Refusal = Extract<WriteOutcome<unknown>, { readonly ok: false }>;

export const DESK_AS_OF: ISODate = CORPUS_AS_OF;

export const NOT_AUTHORIZED_NOTE =
  "The opportunity desk is an operator surface: reading it requires the `opportunity.read` " +
  "capability, which only the operator role holds. This is enforced in the repository layer, " +
  "not by hiding the page — switch identity in the top bar to see it.";

/* ------------------------------------------------------------------ row model */

export interface OpportunityListRow {
  readonly id: string;
  readonly title: string;
  readonly courseTitle: string;
  readonly category: string;
  readonly locale: string;
  readonly localeName: string;
  readonly stage: OpportunityStage;
  readonly stageLabel: string;
  readonly tierLabel: string | null;
  readonly channelLabel: string | null;
  /** Which key this row is ranked by — it differs by stage, on purpose. */
  readonly rankingKeyLabel: string;
  readonly rankingValue: Money | null;
  /** Ordering only. Never rendered, never summed. */
  readonly rankingSort: number | null;
  readonly lossProbabilityPpm: number | null;
  readonly peakWorkingCapitalP90: Money | null;
  readonly breakEvenMonth: number | null;
  readonly evidenceGrade: EvidenceGrade;
  readonly gateText: string;
  readonly gateTone: "neutral" | "good" | "warn" | "bad";
  readonly priced: boolean;
  readonly unpricedDetail: string | null;
  readonly assumptionSetName: string;
}

export interface OpportunityDeskView {
  readonly authorized: boolean;
  readonly writable: boolean;
  readonly asOf: ISODate;
  readonly draws: number;
  readonly seed: number;
  readonly rows: readonly OpportunityListRow[];
  readonly locales: readonly string[];
  readonly categories: readonly string[];
  readonly stages: readonly OpportunityStage[];
  readonly mixedRankingNote: string;
  readonly triadNote: string;
  readonly unpricedCount: number;
  readonly pricedCount: number;
  /**
   * Opportunities the repository returned that could not be assembled. Counted
   * and rendered rather than quietly dropped: a row that vanishes between the
   * database and the screen is the worst possible failure mode for a desk.
   */
  readonly unassembledCount: number;
  readonly unassembledNote: string;
  /** Priced rows whose stage ranking key is at or below zero. */
  readonly lossMakingCount: number;
  /** Rendered only when it applies; empty when it does not. */
  readonly lossMakingNote: string;
  readonly notAuthorizedNote: string;
}

/**
 * Said out loud on the desk rather than left for a reader to rediscover.
 *
 * Under the corpus's own declared assumptions every priceable opportunity has a
 * negative central contribution, and the cause is legible in the unit
 * economics: blended paid CAC is declared in absolute USD minor units while the
 * local list price is scaled DOWN by the locale's purchasing-power index, so a
 * paid order costs more to buy than the operator's co-producer share of it
 * returns. That is a statement about the declared corpus, not a defect in the
 * arithmetic — and a desk whose honest answer is "do none of these" should say
 * so instead of looking broken.
 */
export const UNASSEMBLED_NOTE =
  "These opportunities exist in storage but carry no cost or funnel declaration in the corpus " +
  "package, which is where those two inputs still live — there is no repository method for " +
  "either. It happens when the deployed database holds a different fixture from the corpus this " +
  "build was compiled against. They are counted here rather than silently dropped.";

export const LOSS_MAKING_NOTE =
  "Every priced opportunity here has a negative central contribution. The driver is visible on " +
  "each detail page: declared paid CAC exceeds the operator's co-producer receipt per sale, " +
  "because CAC is declared in absolute USD while the local list price is scaled down by the " +
  "locale's purchasing-power index. The walk-away line on a detail page shows that no " +
  "co-producer share fixes it. This is what the declared assumptions say, not a rendering fault.";

/* ------------------------------------------------------------------ assembly */

interface OpportunityContext {
  readonly opportunity: Opportunity;
  readonly course: Course;
  readonly market: LocaleMarket;
  readonly edition: Edition | null;
  readonly partners: readonly Partner[];
  readonly assumptionSet: AssumptionSet;
  readonly costs: CostInputs;
  readonly funnel: FunnelInputs;
  readonly stage: ForecastStage | null;
  readonly basis: WriteOutcome<PricingBasis>;
  readonly forecast: WriteOutcome<OpportunityForecast> | null;
  readonly gates: GatePresentation;
  readonly territory: string;
  readonly paybackMonths: number | null;
  readonly paybackExceedsHorizon: boolean;
}

async function loadContext(
  ctx: AuthContext,
  repos: Repositories,
  opportunity: Opportunity,
  markets: readonly LocaleMarket[],
): Promise<OpportunityContext | null> {
  const course = await repos.catalog.getCourse(ctx, opportunity.courseId);
  const market = markets.find((m) => m.locale === opportunity.locale) ?? null;
  if (course === null || market === null) return null;

  const editions = await repos.editions.list(ctx, { opportunityId: opportunity.id });
  const edition = editions[0] ?? null;
  const partners = await repos.partners.list(ctx, { locale: opportunity.locale });
  const assumptionSet = await repos.forecasts.getAssumptionSet(ctx, opportunity.assumptionSetId);

  // GAP: `CostInputs` and `FunnelInputs` are corpus facts with no repository
  // method and no field on `CorpusProvider`. They are read from the corpus
  // package directly, which composition is permitted to see. Reported.
  const costs = COST_INPUTS[opportunity.id];
  const funnel = FUNNEL_INPUTS[opportunity.id];
  if (assumptionSet === null || costs === undefined || funnel === undefined) return null;

  const stage = forecastStageOf(opportunity.stage);
  const basis = resolvePricingBasis({
    ...(edition === null ? {} : { channel: edition.channel }),
    buyerCountry: market.country,
    on: DESK_AS_OF,
  });

  const affiliate = affiliateFor(partners);
  const sale = {
    ...(affiliate === undefined ? {} : { affiliatePartyId: affiliate.id }),
    coProducerPpm: DEFAULT_CO_PRODUCER_PPM,
  };

  const forecast =
    stage === null || !basis.ok
      ? null
      : forecastOpportunity({
          tenantId: opportunity.tenantId,
          opportunityId: opportunity.id,
          stage,
          asOf: DESK_AS_OF,
          assumptionSet,
          costs,
          funnel,
          basis: basis.value,
          sale,
        });

  const payback =
    forecast !== null && forecast.ok
      ? requiredPaybackMonths(forecast.value.result.breakEvenMonth, HORIZON_MONTHS)
      : null;

  const territory =
    (edition === null ? undefined : TERRITORY_BY_EDITION[edition.id]) ?? market.country;

  let gates: GatePresentation;
  if (edition === null) {
    gates = presentGates({
      stage: opportunity.stage,
      hasEdition: false,
      report: null,
      partialResults: null,
    });
  } else {
    const facts: GateFacts = {
      stage: opportunity.stage,
      edition,
      course,
      territory,
      locale: opportunity.locale,
      evaluatedAt: gateEvaluatedAt(DESK_AS_OF),
      rights: await repos.rights.listDeclarations(ctx, edition.id),
      voiceConsents: await voiceConsentsFor(ctx, repos, edition),
      sourceAssets: await repos.catalog.listSourceAssets(ctx, course.id),
      clearances: await repos.rights.listClearances(ctx, edition.id),
      partners,
      // GAP: `ComplianceSignoff` has no repository method and no field on
      // `CorpusProvider`, yet the compliance gate cannot run without it.
      signoffs: signoffsForEdition(edition.id),
    };
    gates = presentGates({
      stage: opportunity.stage,
      hasEdition: true,
      report: payback === null ? null : evaluateAllGates(facts, payback.months),
      partialResults: payback === null ? evaluateForecastIndependentGates(facts) : null,
    });
  }

  return {
    opportunity,
    course,
    market,
    edition,
    partners,
    assumptionSet,
    costs,
    funnel,
    stage,
    basis,
    forecast,
    gates,
    territory,
    paybackMonths: payback?.months ?? null,
    paybackExceedsHorizon: payback?.exceedsHorizon ?? false,
  };
}

async function voiceConsentsFor(
  ctx: AuthContext,
  repos: Repositories,
  edition: Edition,
): Promise<readonly VoiceConsent[]> {
  const consent = await repos.rights.getVoiceConsent(ctx, edition.id);
  return consent === null ? [] : [consent];
}

function rowFrom(context: OpportunityContext): OpportunityListRow {
  const stage = context.stage;
  const basis = context.basis;
  const outcome = context.forecast;
  const forecast = outcome !== null && outcome.ok ? outcome.value : null;
  let unpricedDetail: string | null = null;
  if (!basis.ok) unpricedDetail = basis.detail ?? null;
  else if (outcome !== null && !outcome.ok) unpricedDetail = outcome.detail ?? null;

  return {
    id: context.opportunity.id,
    title: context.opportunity.title,
    courseTitle: context.course.title,
    category: context.course.category,
    locale: context.opportunity.locale,
    localeName: context.market.displayName,
    stage: context.opportunity.stage,
    stageLabel: STAGE_LABEL_TEXT[context.opportunity.stage],
    tierLabel: context.edition === null ? null : TIER_LABEL[context.edition.tier],
    channelLabel: context.edition === null ? null : CHANNEL_LABEL[context.edition.channel],
    rankingKeyLabel: stage === null ? "Not forecast" : rankingLabelFor(stage),
    rankingValue: forecast?.rankingValue ?? null,
    rankingSort: sortValueOfMoney(forecast?.rankingValue ?? null),
    lossProbabilityPpm: forecast?.result.lossProbabilityPpm ?? null,
    peakWorkingCapitalP90: forecast?.result.peakWorkingCapitalP90 ?? null,
    breakEvenMonth: forecast?.result.breakEvenMonth ?? null,
    evidenceGrade: forecast?.mapped.widestGrade ?? worstDeclaredGrade(context.assumptionSet),
    gateText: gateSummaryText(context.gates),
    gateTone: gateSummaryTone(context.gates),
    priced: forecast !== null,
    unpricedDetail,
    assumptionSetName: context.assumptionSet.name,
  };
}

/** Worst grade in the DECLARED set, for a row we could not price. Display only. */
function worstDeclaredGrade(set: AssumptionSet): EvidenceGrade {
  const order: readonly EvidenceGrade[] = ["A", "B", "C", "D"];
  let worst = 0;
  for (const input of set.inputs) {
    const index = order.indexOf(input.grade);
    if (index > worst) worst = index;
  }
  return order[worst] ?? "A";
}

/* ---------------------------------------------------------------- the desk */

export async function loadOpportunityDesk(ctx: AuthContext): Promise<OpportunityDeskView> {
  ensureCorpusWired();
  const repos = repositories(ctx);
  const authorized = can(ctx, "opportunity.read");
  const base = {
    authorized,
    lossMakingNote: LOSS_MAKING_NOTE,
    writable: storageIsWritable(),
    asOf: DESK_AS_OF,
    draws: DESK_DRAWS,
    seed: DESK_SEED,
    mixedRankingNote: MIXED_RANKING_NOTE,
    triadNote: TRIAD_NOTE,
    unassembledNote: UNASSEMBLED_NOTE,
    notAuthorizedNote: NOT_AUTHORIZED_NOTE,
  };
  if (!authorized) {
    return {
      ...base,
      rows: [],
      locales: [],
      categories: [],
      stages: [],
      unpricedCount: 0,
      pricedCount: 0,
      unassembledCount: 0,
      lossMakingCount: 0,
    };
  }

  const [opportunities, markets] = await Promise.all([
    repos.opportunities.list(ctx),
    repos.catalog.listMarkets(ctx),
  ]);

  const rows: OpportunityListRow[] = [];
  let unassembled = 0;
  for (const opportunity of opportunities) {
    const context = await loadContext(ctx, repos, opportunity, markets);
    if (context === null) unassembled += 1;
    else rows.push(rowFrom(context));
  }

  const ordered = defaultOrder(rows);
  const priced = ordered.filter((r) => r.rankingValue !== null);
  return {
    ...base,
    rows: ordered,
    locales: [...new Set(ordered.map((r) => r.locale))].sort(),
    categories: [...new Set(ordered.map((r) => r.category))].sort(),
    stages: [...new Set(ordered.map((r) => r.stage))],
    unpricedCount: ordered.filter((r) => !r.priced).length,
    pricedCount: priced.length,
    unassembledCount: unassembled,
    lossMakingCount: priced.filter((r) => (r.rankingSort ?? 0) <= 0).length,
  };
}

/* --------------------------------------------------------------- the detail */

/**
 * `modelled`   — the forecast consumed this input and its grade set a width.
 * `declared`   — declared with evidence, but the engine has no role for it. It
 *                is shown rather than dropped, and it moves nothing.
 * `not_run`    — no forecast ran, so nothing consumed anything. Saying
 *                "modelled" here would claim a run that never happened.
 */
export type EvidenceInputState = "modelled" | "declared" | "not_run";

export interface EvidenceInputView {
  readonly id: string;
  readonly label: string;
  readonly grade: EvidenceGrade;
  readonly provenance: Provenance;
  readonly widthMechanism: "kappa" | "spread";
  readonly description: string;
  readonly state: EvidenceInputState;
}

export interface CostLineView {
  readonly code: string;
  readonly label: string;
  readonly detail: string;
  readonly amount: Money;
}

export interface DemandEvidenceView {
  readonly gapType: "no_edition" | "thin_edition" | "existing_edition";
  readonly gapLabel: string;
  readonly searchDemandIndex: number;
  readonly searchDemandNote: string;
  readonly nativeCompetitorCount: number;
  readonly demandTrendPpm: Ppm;
  readonly demandTrendNote: string;
  readonly learnerPopulation: number;
  readonly expansionFactor: number;
  readonly displayCurrency: string;
  readonly currencyNote: string;
  readonly marketProvenance: Provenance;
  readonly courseProvenance: Provenance;
}

export interface OpportunityDetailView {
  readonly id: string;
  readonly title: string;
  readonly stage: OpportunityStage;
  readonly stageLabel: string;
  readonly courseTitle: string;
  readonly instructor: string;
  readonly category: string;
  readonly locale: string;
  readonly localeName: string;
  readonly territory: string;
  readonly asOf: ISODate;
  readonly writable: boolean;
  readonly assumptionSetId: string;
  readonly assumptionSetName: string;

  readonly tier: ProductionTier | null;
  readonly tierLabel: string | null;
  readonly channel: Channel | null;
  readonly channelLabel: string | null;
  readonly editionStatus: string | null;
  readonly couplingNote: string;

  readonly pricing: WriteOutcome<PricingBasis>;
  readonly pricingSummary: string;
  readonly forecast: OpportunityForecast | null;
  readonly forecastRefusal: Refusal | null;
  readonly rankingKeyLabel: string;
  readonly rankingValue: Money | null;
  readonly triadNote: string;
  readonly draws: number;
  readonly seed: number;
  readonly monthly: readonly MonthlyProjection[];
  readonly sensitivity: readonly SensitivityBar[];
  readonly sensitivityCentre: Money | null;

  readonly gates: GatePresentation;
  readonly paybackMonths: number | null;
  readonly paybackExceedsHorizon: boolean;
  readonly decayHalfLifeMonths: number;

  readonly demand: DemandEvidenceView;
  readonly waterfall: WaterfallView | null;
  readonly costLines: readonly CostLineView[];
  readonly costTotal: Money;
  readonly walkAway: WalkAwayLine | null;
  readonly inputs: readonly EvidenceInputView[];
}

export const COUPLING_NOTE =
  "Production tier and distribution channel are ONE decision, not two: a channel can reject a " +
  "tier. The Udemy Subscriptions Program takes fully localized editions and refuses a dub-only " +
  "one, so raising the tier and changing the channel are the same negotiation.";

function demandEvidence(course: Course, market: LocaleMarket): DemandEvidenceView {
  const thin = course.thinLocales.includes(market.locale);
  const exists = course.existingLocales.includes(market.locale);
  const gapType = thin ? "thin_edition" : exists ? "existing_edition" : "no_edition";
  return {
    gapType,
    gapLabel:
      gapType === "thin_edition"
        ? "Thin edition — an edition exists but is subtitle-only or poorly rated"
        : gapType === "no_edition"
          ? "No edition — the course has never been published in this locale"
          : "Existing edition — the course is already published in this locale",
    searchDemandIndex: market.searchDemandIndex,
    searchDemandNote:
      "Corpus-relative index across these ten locales only, with pt-BR set to 100. It is NOT " +
      "search volume and cannot be compared with anything outside this corpus.",
    nativeCompetitorCount: market.nativeCompetitorCount,
    demandTrendPpm: market.demandTrendPpm,
    demandTrendNote:
      "A RATIO of the prior twelve months, not a delta: 1,000,000 ppm is flat, below it is a " +
      "decline.",
    learnerPopulation: market.learnerPopulation,
    expansionFactor: market.expansionFactor,
    displayCurrency: market.currency,
    currencyNote:
      "Local currency is display-only. There is no FX anywhere in Crosscourse and every figure " +
      "on this page is reported in USD.",
    marketProvenance: market.provenance,
    courseProvenance: course.provenance,
  };
}

function costLines(costs: CostInputs): { lines: readonly CostLineView[]; total: Money } {
  const lines: CostLineView[] = [];
  let total = 0n;
  const push = (code: string, label: string, detail: string, amount: Money): void => {
    if (BigInt(amount.minor) === 0n) return;
    lines.push({ code, label, detail, amount });
    total += BigInt(amount.minor);
  };

  push("diligence", "Rights diligence", "Incurred whether or not the deal closes; zero once committed.", costs.diligence);
  push("minimum_guarantee", "Minimum guarantee", "Advance against the rights holder's share.", costs.minimumGuarantee);
  push("setup", "Setup", "One-off cost of standing the edition up.", costs.setup);
  for (const line of costs.productionLines) {
    const amount = (BigInt(Math.round(line.quantity * 1000)) * BigInt(line.unitRate.minor)) / 1000n;
    push(
      `production_${line.code}`,
      line.label,
      `${line.quantity} × ${line.unitRate.minor} minor units`,
      { currency: line.unitRate.currency, minor: amount.toString() },
    );
  }
  const qa = (BigInt(Math.round(costs.qaHours * 1000)) * BigInt(costs.qaHourlyRate.minor)) / 1000n;
  push("qa", "QA", `${costs.qaHours} h at the declared QA rate.`, {
    currency: costs.qaHourlyRate.currency,
    minor: qa.toString(),
  });
  push("asset_replacement", "Asset replacement", "Replacing third-party assets that are not sublicensable.", costs.assetReplacement);

  return {
    lines,
    total: { currency: costs.setup.currency, minor: total.toString() },
  };
}

function inputViews(context: OpportunityContext): readonly EvidenceInputView[] {
  const forecast = context.forecast !== null && context.forecast.ok ? context.forecast.value : null;
  const modelled: readonly UncertainInput[] = forecast?.mapped.set.inputs ?? [];
  const unmodelled: readonly UncertainInput[] = forecast?.mapped.unmodelled ?? [];
  const declared = forecast === null ? context.assumptionSet.inputs : [...modelled, ...unmodelled];
  const unmodelledIds = new Set(unmodelled.map((i) => i.id));

  return declared.map((input) => ({
    id: input.id,
    label: input.label,
    grade: input.grade,
    provenance: input.provenance,
    widthMechanism: widthMechanismOf(input),
    description: describeInput(input),
    state:
      forecast === null ? "not_run" : unmodelledIds.has(input.id) ? "declared" : "modelled",
  }));
}

export async function loadOpportunityDetail(
  ctx: AuthContext,
  id: OpportunityId,
): Promise<OpportunityDetailView | null> {
  ensureCorpusWired();
  if (!can(ctx, "opportunity.read")) return null;
  const repos = repositories(ctx);
  const opportunity = await repos.opportunities.get(ctx, id);
  if (opportunity === null) return null;
  const markets = await repos.catalog.listMarkets(ctx);
  const context = await loadContext(ctx, repos, opportunity, markets);
  if (context === null) return null;

  const basis = context.basis;
  const outcome = context.forecast;
  const forecast = outcome !== null && outcome.ok ? outcome.value : null;
  let refusal: Refusal | null = null;
  if (!basis.ok) refusal = basis;
  else if (outcome !== null && !outcome.ok) refusal = outcome;

  const costs = costLines(context.costs);
  const stage = context.stage;

  const walkAway =
    forecast === null || stage === null || !basis.ok
      ? null
      : walkAwayLine(
          {
            tenantId: opportunity.tenantId,
            opportunityId: opportunity.id,
            stage,
            asOf: DESK_AS_OF,
            assumptionSet: context.assumptionSet,
            costs: context.costs,
            funnel: context.funnel,
            basis: basis.value,
            sale: forecast.sale,
          } satisfies ForecastArgs,
          rankingLabelFor(stage),
        );

  return {
    id: opportunity.id,
    title: opportunity.title,
    stage: opportunity.stage,
    stageLabel: STAGE_LABEL_TEXT[opportunity.stage],
    courseTitle: context.course.title,
    instructor: context.course.instructor,
    category: context.course.category,
    locale: opportunity.locale,
    localeName: context.market.displayName,
    territory: context.territory,
    asOf: DESK_AS_OF,
    writable: storageIsWritable(),
    assumptionSetId: context.assumptionSet.id,
    assumptionSetName: context.assumptionSet.name,

    tier: context.edition?.tier ?? null,
    tierLabel: context.edition === null ? null : TIER_LABEL[context.edition.tier],
    channel: context.edition?.channel ?? null,
    channelLabel: context.edition === null ? null : CHANNEL_LABEL[context.edition.channel],
    editionStatus: context.edition?.status ?? null,
    couplingNote: COUPLING_NOTE,

    pricing: basis,
    pricingSummary: basis.ok
      ? `${describeDimensions(basis.value.dimensions)} — rule ${basis.value.rule.id}`
      : "No settlement rule on file for these dimensions.",
    forecast,
    forecastRefusal: refusal,
    rankingKeyLabel: stage === null ? "Not forecast" : rankingLabelFor(stage),
    rankingValue: forecast?.rankingValue ?? null,
    triadNote: TRIAD_NOTE,
    draws: DESK_DRAWS,
    seed: DESK_SEED,
    monthly: forecast?.result.monthly ?? [],
    sensitivity: forecast?.result.sensitivity ?? [],
    sensitivityCentre: forecast?.rankingValue ?? null,

    gates: context.gates,
    paybackMonths: context.paybackMonths,
    paybackExceedsHorizon: context.paybackExceedsHorizon,
    decayHalfLifeMonths: DECAY_HALF_LIFE_MONTHS[context.course.decayClass],

    demand: demandEvidence(context.course, context.market),
    waterfall:
      forecast === null || !basis.ok
        ? null
        : waterfallFor(
            basis.value,
            forecast.sale,
            forecast.centralGross,
            `${DESK_AS_OF}T00:00:00.000Z`,
          ),
    costLines: costs.lines,
    costTotal: costs.total,
    walkAway,
    inputs: inputViews(context),
  };
}

export const GATE_COUNT = GATE_KINDS.length;

/* ------------------------------------------------------------- the scenarios */

export interface ScenarioColumn {
  readonly assumptionSetId: string;
  readonly name: string;
  readonly notes: string | null;
  readonly rankingValue: Money | null;
  readonly contributionP10: Money | null;
  readonly contributionP50: Money | null;
  readonly contributionP90: Money | null;
  readonly lossProbabilityPpm: number | null;
  readonly peakWorkingCapitalP90: Money | null;
  readonly breakEvenMonth: number | null;
  readonly widestGrade: EvidenceGrade;
  readonly inputs: readonly EvidenceInputView[];
  readonly selected: boolean;
  readonly refusalDetail: string | null;
  /** Ids of inputs whose declaration differs from the selected set. */
  readonly differingInputIds: readonly string[];
}

export interface ScenarioComparisonView {
  readonly id: string;
  readonly title: string;
  readonly stage: OpportunityStage;
  readonly stageLabel: string;
  readonly rankingKeyLabel: string;
  readonly asOf: ISODate;
  readonly draws: number;
  readonly seed: number;
  readonly writable: boolean;
  readonly columns: readonly ScenarioColumn[];
  readonly pricing: WriteOutcome<PricingBasis>;
  readonly frozenBy: readonly string[];
  readonly triadNote: string;
}

export async function loadOpportunityScenarios(
  ctx: AuthContext,
  id: OpportunityId,
): Promise<ScenarioComparisonView | null> {
  ensureCorpusWired();
  if (!can(ctx, "opportunity.read")) return null;
  const repos = repositories(ctx);
  const opportunity = await repos.opportunities.get(ctx, id);
  if (opportunity === null) return null;
  const markets = await repos.catalog.listMarkets(ctx);
  const context = await loadContext(ctx, repos, opportunity, markets);
  if (context === null) return null;

  const sets = await repos.forecasts.listAssumptionSets(ctx);
  const stage = context.stage;
  const selectedInputs =
    context.forecast !== null && context.forecast.ok
      ? context.forecast.value.mapped.set.inputs
      : context.assumptionSet.inputs;

  const columns: ScenarioColumn[] = [];
  for (const set of sets) {
    const outcome =
      stage === null || !context.basis.ok
        ? null
        : forecastOpportunity({
            tenantId: opportunity.tenantId,
            opportunityId: opportunity.id,
            stage,
            asOf: DESK_AS_OF,
            assumptionSet: set,
            costs: context.costs,
            funnel: context.funnel,
            basis: context.basis.value,
            sale:
              context.forecast !== null && context.forecast.ok
                ? context.forecast.value.sale
                : { coProducerPpm: DEFAULT_CO_PRODUCER_PPM },
          });
    const value = outcome !== null && outcome.ok ? outcome.value : null;
    const inputs: readonly UncertainInput[] = value?.mapped.set.inputs ?? set.inputs;

    columns.push({
      assumptionSetId: set.id,
      name: set.name,
      notes: set.notes ?? null,
      rankingValue: value?.rankingValue ?? null,
      contributionP10: value?.result.contributionP10 ?? null,
      contributionP50: value?.result.contributionP50 ?? null,
      contributionP90: value?.result.contributionP90 ?? null,
      lossProbabilityPpm: value?.result.lossProbabilityPpm ?? null,
      peakWorkingCapitalP90: value?.result.peakWorkingCapitalP90 ?? null,
      breakEvenMonth: value?.result.breakEvenMonth ?? null,
      widestGrade: value?.mapped.widestGrade ?? worstDeclaredGrade(set),
      inputs: inputs.map((input): EvidenceInputView => ({
        id: input.id,
        label: input.label,
        grade: input.grade,
        provenance: input.provenance,
        widthMechanism: widthMechanismOf(input),
        description: describeInput(input),
        state: value === null ? "not_run" : "modelled",
      })),
      selected: set.id === context.assumptionSet.id,
      refusalDetail: outcome !== null && !outcome.ok ? outcome.detail ?? null : null,
      differingInputIds: differingAgainst(selectedInputs, inputs),
    });
  }

  const committed = (await repos.opportunities.list(ctx, { stage: "committed" })).filter(
    (o) => sets.some((s) => s.id === o.assumptionSetId),
  );

  return {
    id: opportunity.id,
    title: opportunity.title,
    stage: opportunity.stage,
    stageLabel: STAGE_LABEL_TEXT[opportunity.stage],
    rankingKeyLabel: stage === null ? "Not forecast" : rankingLabelFor(stage),
    asOf: DESK_AS_OF,
    draws: DESK_DRAWS,
    seed: DESK_SEED,
    writable: storageIsWritable(),
    columns,
    pricing: context.basis,
    frozenBy: committed.map((o) => o.title),
    triadNote: TRIAD_NOTE,
  };
}

function differingAgainst(
  selected: readonly UncertainInput[],
  other: readonly UncertainInput[],
): readonly string[] {
  const bySelected = new Map(selected.map((i) => [i.id, JSON.stringify(i)]));
  const out: string[] = [];
  for (const input of other) {
    const seen = bySelected.get(input.id);
    if (seen === undefined || seen !== JSON.stringify(input)) out.push(input.id);
  }
  return out;
}
