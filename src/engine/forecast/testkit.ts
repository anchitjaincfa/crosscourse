/**
 * Test-only fixtures for the forecast engine.
 *
 * This module exists so the forecast tests can inject a settlement port WITHOUT
 * importing `src/engine/rules/**`, which another agent owns. The waterfall
 * implemented here is the canonical-fixture arithmetic, present purely so the
 * forecast has something concrete to compose against; the real implementation
 * lives in the rules engine and replaces this at integration.
 *
 * Nothing in `src/app`, `src/server` or `src/composition` may import this.
 */
import type {
  AssumptionSet,
  CostInputs,
  ForecastRequest,
  FunnelInputs,
  ISOInstant,
  Money,
  SettlementQuote,
  SettlementRule,
  UncertainInput,
} from "@/contracts";
import { asId, isoDate, isoInstant, money, toMinor } from "@/contracts";
import type { ForecastPorts, SettlementPort } from "./ports";

const HALF_UP_OFFSET = 500_000n;
const rate = (base: bigint, ppmRate: bigint): bigint => (base * ppmRate + HALF_UP_OFFSET) / 1_000_000n;

export const TEST_RULE: SettlementRule = {
  id: asId<"RuleSnapshot">("rul_hotmart_us_br_card_2026"),
  platform: "hotmart",
  productType: "digital_course",
  producerCountry: "US",
  buyerCountry: "BR",
  currency: "USD",
  paymentMethod: "card",
  effectiveFrom: isoDate("2026-01-01"),
  rounding: "half_up",
  preCommissionFees: [
    { code: "hotmart_rate", label: "Hotmart rate", ratePpm: 99_000, fixed: money(0), paymentMethods: [] },
    { code: "hotmart_fixed", label: "Hotmart fixed", ratePpm: 0, fixed: money(100), paymentMethods: [] },
  ],
  affiliateRatePpm: 400_000,
  refundWindowDays: 30,
  reserveRatePpm: 100_000,
  reserveHoldDays: 60,
  settlementLagDays: 30,
  source: {
    url: "https://help.hotmart.com/",
    asOf: isoDate("2026-09-01"),
    status: "inferred",
    note: "Simulated corpus figure; not a claim about live Hotmart policy.",
  },
};

export const TEST_OPERATOR_PARTY_ID = "pty_operator";
export const TEST_CO_PRODUCER_PPM = 600_000n;

/**
 * The canonical waterfall: platform fees off the gross, affiliate on the NET,
 * co-producers on the POST-AFFILIATE remainder, producer takes the residual.
 * Applying the affiliate rate to the gross is the specific bug the canonical
 * fixture exists to catch, so this helper must never do it.
 */
export function testQuote(gross: Money, _occurredAt: ISOInstant): SettlementQuote {
  const g = toMinor(gross);
  const rateFee = rate(g, 99_000n);
  const fixedFee = g > 0n ? 100n : 0n;
  const net = g - rateFee - fixedFee;
  const affiliate = rate(net, 400_000n);
  const remainder = net - affiliate;
  const coProducer = rate(remainder, TEST_CO_PRODUCER_PPM);
  const producer = remainder - coProducer;
  return {
    ruleSnapshotId: TEST_RULE.id,
    gross,
    net: money(net, gross.currency),
    lines: [
      { kind: "platform_fee", code: "hotmart_rate", amount: money(rateFee, gross.currency) },
      { kind: "platform_fee", code: "hotmart_fixed", amount: money(fixedFee, gross.currency) },
      { kind: "affiliate", code: "affiliate_commission", partyId: "pty_seller_br", amount: money(affiliate, gross.currency) },
      { kind: "co_producer", code: "co_producer_share", partyId: TEST_OPERATOR_PARTY_ID, amount: money(coProducer, gross.currency) },
      { kind: "producer", code: "producer_residual", partyId: "pty_rights_holder", amount: money(producer, gross.currency) },
    ],
  };
}

export const testSettlementPort: SettlementPort = {
  rule: TEST_RULE,
  quote: testQuote,
  operatorPartyId: TEST_OPERATOR_PARTY_ID,
};

export const testPorts: ForecastPorts = {
  settlement: testSettlementPort,
  chargeback: { disputeFee: money(1500), chargebackWindowDays: 120 },
};

/* ------------------------------------------------------------- requests */

const prov = (kind: "observed" | "declared" | "default") => ({ kind, sourceAsOf: isoDate("2026-09-01") });

export function inputs(overrides: Partial<Record<string, UncertainInput>> = {}): UncertainInput[] {
  const base: UncertainInput[] = [
    {
      id: "price",
      label: "Realized price",
      kind: "pert",
      low: 2400,
      mode: 3200,
      high: 4200,
      grade: "B",
      provenance: prov("observed"),
      domain: [500, 20000],
    },
    {
      id: "cac",
      label: "Blended paid CAC",
      kind: "lognormal",
      p50: 1400,
      p90: 2600,
      grade: "C",
      provenance: prov("declared"),
    },
    {
      id: "conversion",
      label: "Owned-funnel conversion",
      kind: "rate",
      mean: 0.02,
      grade: "B",
      provenance: prov("observed"),
    },
    {
      id: "refund_rate",
      label: "Refund rate",
      kind: "rate",
      mean: 0.08,
      grade: "B",
      provenance: prov("observed"),
    },
    {
      id: "chargeback_rate",
      label: "Chargeback rate",
      kind: "rate",
      mean: 0.006,
      grade: "C",
      provenance: prov("declared"),
    },
    {
      id: "schedule_slip_days",
      label: "Schedule slip (days)",
      kind: "pert",
      low: 0,
      mode: 14,
      high: 45,
      grade: "C",
      provenance: prov("declared"),
      domain: [0, 120],
    },
  ];
  return base.map((i) => overrides[i.id] ?? i);
}

export function assumptionSet(list: readonly UncertainInput[] = inputs()): AssumptionSet {
  return {
    id: asId<"AssumptionSet">("asm_test"),
    tenantId: asId<"Tenant">("tnt_demo"),
    name: "Test assumptions",
    version: 1,
    createdAt: isoInstant("2026-09-08T00:00:00.000Z"),
    inputs: list,
  };
}

export const TEST_COSTS: CostInputs = {
  diligence: money(0),
  minimumGuarantee: money(150_000),
  setup: money(40_000),
  productionLines: [
    { code: "dub", label: "AI dub", quantity: 6, unitRate: money(28_000) },
    { code: "subs", label: "Subtitles", quantity: 6, unitRate: money(4_000) },
  ],
  qaHours: 24,
  qaHourlyRate: money(6_500),
  assetReplacement: money(30_000),
  monthlyMarketingSpend: money(120_000),
  supportCostPerLearner: money(180),
  monthlyOps: money(35_000),
  monthlyRefresh: money(12_000),
};

export const TEST_FUNNEL: FunnelInputs = {
  monthlyOwnedVisits: 24_000,
  listPrice: money(3_200),
  studioHours: 40,
};

export interface RequestOverrides {
  readonly stage?: "prospect" | "committed";
  readonly seed?: number;
  readonly draws?: number;
  readonly costs?: Partial<CostInputs>;
  readonly funnel?: Partial<FunnelInputs>;
  readonly inputs?: readonly UncertainInput[];
  readonly asOf?: string;
}

export function testRequest(o: RequestOverrides = {}): ForecastRequest {
  return {
    tenantId: asId<"Tenant">("tnt_demo"),
    opportunityId: asId<"Opportunity">("opp_negotiation_pt_br"),
    editionId: asId<"Edition">("edn_negotiation_pt_br_v1"),
    stage: o.stage ?? "committed",
    asOf: isoDate(o.asOf ?? "2026-09-08"),
    seed: o.seed ?? 20260908,
    draws: o.draws ?? 400,
    assumptionSet: assumptionSet(o.inputs ?? inputs()),
    costs: { ...TEST_COSTS, ...o.costs },
    funnel: { ...TEST_FUNNEL, ...o.funnel },
    ruleSnapshotId: TEST_RULE.id,
  };
}
