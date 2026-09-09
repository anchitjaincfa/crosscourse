/**
 * Crosscourse corpus — assumption sets, cost inputs and funnel inputs.
 *
 * EVIDENCE WIDENS INTERVALS. Each input carries its OWN grade, and the grade is
 * what sets that input's distribution width (kappa for rates, spread for PERT).
 * There is deliberately no aggregate grade anywhere: feeding a blended grade
 * back into the distributions would be circular. The grades below therefore
 * VARY across inputs on purpose — a corpus where everything is graded B makes
 * the whole mechanic invisible.
 *
 * Units, stated once so nothing has to guess:
 *   - rate inputs are fractions in [0, 1]
 *   - `price_achieved` is a PERT over REALISED PRICE AS A FRACTION OF LIST
 *   - `cac` is USD MINOR UNITS per acquired order (1450 = $14.50); it is a
 *     forecast input, not a money boundary value, so it is a plain number
 *   - `schedule_slip_days` is a categorical over 0 / 30 / 60 / 90 days
 *
 * Every number is a DECLARED ASSUMPTION about a simulated market. None of it
 * was measured.
 */
import type {
  AssumptionSet,
  AssumptionSetId,
  CostInputs,
  FunnelInputs,
  UncertainInput,
} from "@/contracts";
import { isoInstant, money } from "@/contracts";
import { declared, defaulted } from "./provenance";
import { ASSUMPTION_SET_IDS, OPPORTUNITIES } from "./opportunities";
import { COURSE_BY_ID } from "./courses";
import { MARKET_BY_LOCALE } from "./markets";
import { TENANT_ID } from "./partners";

interface Shape {
  readonly conversion: { readonly mean: number; readonly grade: UncertainInput["grade"] };
  readonly price: {
    readonly low: number;
    readonly mode: number;
    readonly high: number;
    readonly grade: UncertainInput["grade"];
  };
  readonly refund: { readonly mean: number; readonly grade: UncertainInput["grade"] };
  readonly chargeback: { readonly mean: number; readonly grade: UncertainInput["grade"] };
  readonly installmentFailure: { readonly mean: number; readonly grade: UncertainInput["grade"] };
  readonly cac: { readonly p50: number; readonly p90: number; readonly grade: UncertainInput["grade"] };
  readonly rightsClose: { readonly mean: number; readonly grade: UncertainInput["grade"] };
  readonly slip: {
    readonly weights: readonly [number, number, number, number];
    readonly grade: UncertainInput["grade"];
  };
}

function inputsFor(shape: Shape): readonly UncertainInput[] {
  return Object.freeze<UncertainInput[]>([
    {
      id: "local_conversion_rate",
      label: "Local conversion rate (visit to paid order)",
      kind: "rate",
      mean: shape.conversion.mean,
      grade: shape.conversion.grade,
      provenance: declared("Stated from the operator's prior localized launches."),
    },
    {
      id: "price_achieved",
      label: "Realised price as a fraction of list price",
      kind: "pert",
      low: shape.price.low,
      mode: shape.price.mode,
      high: shape.price.high,
      grade: shape.price.grade,
      provenance: declared("Marketplace discounting is habitual; list price is rarely realised."),
      domain: [0, 1] as const,
    },
    {
      id: "refund_rate",
      label: "Refund rate inside the platform guarantee window",
      kind: "rate",
      mean: shape.refund.mean,
      grade: shape.refund.grade,
      provenance: declared("Stated per platform guarantee window, not per calendar month."),
    },
    {
      id: "chargeback_rate",
      label: "Chargeback rate",
      kind: "rate",
      mean: shape.chargeback.mean,
      grade: shape.chargeback.grade,
      provenance: declared("Card-present fraud patterns vary sharply by rail and territory."),
    },
    {
      id: "installment_failure_rate",
      label: "Installment plan failure rate",
      kind: "rate",
      mean: shape.installmentFailure.mean,
      grade: shape.installmentFailure.grade,
      provenance: declared(
        "Installment culture is strong in BR, MX and TR, so a failed instalment is a " +
          "distinct loss path from a refund and is modelled separately.",
      ),
    },
    {
      id: "cac",
      label: "Customer acquisition cost, paid funnel (USD minor units per order)",
      kind: "lognormal",
      p50: shape.cac.p50,
      p90: shape.cac.p90,
      grade: shape.cac.grade,
      provenance: declared("Lognormal because acquisition cost has a long right tail."),
    },
    {
      id: "rights_close_probability",
      label: "Probability the rights grant actually closes",
      kind: "rate",
      mean: shape.rightsClose.mean,
      grade: shape.rightsClose.grade,
      provenance: declared(
        "Applies at PROSPECT stage only. A committed opportunity has q = 1 by definition.",
      ),
    },
    {
      id: "schedule_slip_days",
      label: "Schedule slip before launch (days)",
      kind: "categorical",
      options: [
        { value: 0, weight: shape.slip.weights[0] },
        { value: 30, weight: shape.slip.weights[1] },
        { value: 60, weight: shape.slip.weights[2] },
        { value: 90, weight: shape.slip.weights[3] },
      ],
      grade: shape.slip.grade,
      provenance: defaulted("House default. Slip is discrete because production gates are discrete."),
    },
  ]);
}

const CONSERVATIVE: Shape = {
  conversion: { mean: 0.012, grade: "D" },
  price: { low: 0.28, mode: 0.4, high: 0.55, grade: "C" },
  refund: { mean: 0.11, grade: "B" },
  chargeback: { mean: 0.014, grade: "C" },
  installmentFailure: { mean: 0.09, grade: "D" },
  cac: { p50: 2600, p90: 6200, grade: "D" },
  rightsClose: { mean: 0.28, grade: "D" },
  slip: { weights: [0.2, 0.35, 0.28, 0.17], grade: "C" },
};

const BASE: Shape = {
  conversion: { mean: 0.021, grade: "C" },
  price: { low: 0.35, mode: 0.5, high: 0.68, grade: "B" },
  refund: { mean: 0.08, grade: "B" },
  chargeback: { mean: 0.009, grade: "C" },
  installmentFailure: { mean: 0.06, grade: "C" },
  cac: { p50: 1800, p90: 3900, grade: "C" },
  rightsClose: { mean: 0.45, grade: "C" },
  slip: { weights: [0.4, 0.34, 0.18, 0.08], grade: "B" },
};

const OPTIMISTIC: Shape = {
  conversion: { mean: 0.034, grade: "B" },
  price: { low: 0.45, mode: 0.62, high: 0.8, grade: "A" },
  refund: { mean: 0.055, grade: "A" },
  chargeback: { mean: 0.006, grade: "B" },
  installmentFailure: { mean: 0.04, grade: "B" },
  cac: { p50: 1200, p90: 2200, grade: "B" },
  rightsClose: { mean: 0.62, grade: "B" },
  slip: { weights: [0.62, 0.25, 0.09, 0.04], grade: "A" },
};

const set = (
  id: AssumptionSetId,
  name: string,
  shape: Shape,
  notes: string,
): AssumptionSet =>
  Object.freeze({
    id,
    tenantId: TENANT_ID,
    name,
    version: 1,
    createdAt: isoInstant("2026-09-08T00:00:00.000Z"),
    inputs: inputsFor(shape),
    notes,
  });

export const ASSUMPTION_SETS: readonly AssumptionSet[] = Object.freeze<AssumptionSet[]>([
  set(
    ASSUMPTION_SET_IDS.conservative,
    "Conservative",
    CONSERVATIVE,
    "Weakest evidence in the corpus. Four inputs are graded D, so the intervals it " +
      "produces are the widest — that widening is the point, not a defect.",
  ),
  set(
    ASSUMPTION_SET_IDS.base,
    "Base",
    BASE,
    "The default set. Grades sit mostly at B and C; no input claims grade A.",
  ),
  set(
    ASSUMPTION_SET_IDS.optimistic,
    "Optimistic",
    OPTIMISTIC,
    "Best-evidenced set. Two inputs reach grade A, which NARROWS their intervals; it " +
      "does not move any median on its own.",
  ),
]);

export const ASSUMPTION_SET_BY_ID: ReadonlyMap<string, AssumptionSet> = new Map(
  ASSUMPTION_SETS.map((s) => [s.id, s]),
);

/* ------------------------------------------------------------ cost inputs */

/** Per-minute production rates by tier, in USD minor units. Declared house rates. */
const TIER_UNIT_RATE_MINOR: Readonly<Record<string, number>> = {
  subtitles: 90,
  ai_dub: 260,
  localized_assets: 420,
  native_record: 1400,
};

/**
 * The tier a forecast is costed against. For opportunities that already have an
 * edition this is the edition's tier; for the rest it is the tier the operator
 * intends. Recorded here rather than inferred so a forecast is reproducible.
 */
const COSTED_TIER: Readonly<Record<string, string>> = {
  opp_negotiation_pt_br: "ai_dub",
  opp_b2b_sales_es_es: "ai_dub",
  opp_sql_analytics_es_mx: "ai_dub",
  opp_paid_ads_id_id: "localized_assets",
  opp_pm_fundamentals_tr_tr: "ai_dub",
  opp_personal_finance_hi_in: "ai_dub",
  opp_ux_research_ja_jp: "subtitles",
  opp_gridpilot_de_de: "subtitles",
  opp_react_patterns_fr_fr: "subtitles",
  opp_portrait_lighting_ar_eg: "ai_dub",
  opp_business_english_tr_tr: "ai_dub",
  opp_excel_modelling_pt_br: "ai_dub",
  opp_devops_pipelines_de_de: "subtitles",
  opp_design_systems_ja_jp: "subtitles",
  opp_agile_delivery_es_mx: "ai_dub",
  opp_python_dataviz_hi_in: "ai_dub",
  opp_seo_foundations_id_id: "ai_dub",
  opp_k8s_ops_ja_jp: "subtitles",
};

function costsFor(opportunityId: string): CostInputs {
  const opp = OPPORTUNITIES.find((o) => o.id === opportunityId);
  if (!opp) throw new Error(`unknown opportunity ${opportunityId}`);
  const course = COURSE_BY_ID.get(opp.courseId);
  if (!course) throw new Error(`opportunity ${opportunityId} references unknown course`);
  const market = MARKET_BY_LOCALE.get(opp.locale);
  if (!market) throw new Error(`opportunity ${opportunityId} references unknown locale`);
  const tier = COSTED_TIER[opportunityId] ?? "ai_dub";
  const unitRate = TIER_UNIT_RATE_MINOR[tier] ?? 260;

  /** Script length scales with the locale's expansion factor. Minutes, rounded up. */
  const localizedMinutes = Math.ceil(course.runtimeMinutes * market.expansionFactor);

  /** DILIGENCE IS ZERO ONCE COMMITTED. At that point it is sunk, not forecastable. */
  const committed = opp.stage === "committed";
  const diligenceMinor = committed ? 0 : 180_000;

  const qaHours = Math.ceil(course.runtimeMinutes / 40) + (tier === "subtitles" ? 2 : 6);

  return Object.freeze({
    diligence: money(diligenceMinor),
    minimumGuarantee: money(committed ? 250_000 : 0),
    setup: money(45_000),
    productionLines: Object.freeze([
      {
        code: "localization",
        label: `Localization at ${tier} tier`,
        quantity: localizedMinutes,
        unitRate: money(unitRate),
      },
      {
        code: "store_assets",
        label: "Store page, thumbnails and captions",
        quantity: 1,
        unitRate: money(38_000),
      },
    ]),
    qaHours,
    qaHourlyRate: money(6500),
    assetReplacement: money(tier === "subtitles" ? 0 : 72_000),
    monthlyMarketingSpend: money(committed ? 140_000 : 60_000),
    supportCostPerLearner: money(85),
    monthlyOps: money(52_000),
    monthlyRefresh: money(course.decayClass === "fast" ? 90_000 : course.decayClass === "medium" ? 40_000 : 15_000),
  });
}

function funnelFor(opportunityId: string): FunnelInputs {
  const opp = OPPORTUNITIES.find((o) => o.id === opportunityId);
  if (!opp) throw new Error(`unknown opportunity ${opportunityId}`);
  const course = COURSE_BY_ID.get(opp.courseId);
  if (!course) throw new Error(`opportunity ${opportunityId} references unknown course`);
  const market = MARKET_BY_LOCALE.get(opp.locale);
  if (!market) throw new Error(`opportunity ${opportunityId} references unknown locale`);
  const tier = COSTED_TIER[opportunityId] ?? "ai_dub";

  /**
   * Owned visits scale with the locale's demand index. Paid and owned funnels
   * are DISJOINT partitions in the forecast contract: CAC applies to the paid
   * side only, and it is never sampled against these visits.
   */
  const monthlyOwnedVisits = Math.round(market.searchDemandIndex * 42);

  /**
   * Local list price: the US list price scaled by the purchasing-power index.
   * Done in bigint with an integer ppm factor — money never touches a float,
   * not even in a fixture.
   */
  const ppIndexPpm = BigInt(Math.round(market.ppIndex * 1_000_000));
  const localListMinor = (BigInt(course.listPrice.minor) * ppIndexPpm) / 1_000_000n;

  const studioHours =
    Math.ceil((course.runtimeMinutes * market.expansionFactor) / 30) +
    (tier === "subtitles" ? 6 : tier === "localized_assets" ? 28 : 18);

  return Object.freeze({
    monthlyOwnedVisits,
    listPrice: money(localListMinor),
    studioHours,
  });
}

export const COST_INPUTS: Readonly<Record<string, CostInputs>> = Object.freeze(
  Object.fromEntries(OPPORTUNITIES.map((o) => [o.id, costsFor(o.id)])),
);

export const FUNNEL_INPUTS: Readonly<Record<string, FunnelInputs>> = Object.freeze(
  Object.fromEntries(OPPORTUNITIES.map((o) => [o.id, funnelFor(o.id)])),
);
