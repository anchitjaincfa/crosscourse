/**
 * THE CANONICAL LIFECYCLE FIXTURE — IMMUTABLE.
 *
 * This is the anti-drift artifact. Eight parallel agents will otherwise invent
 * eight slightly different meanings for "settled", "reconciled" and "approved".
 * Every branch must keep these exact numbers green before it may be merged.
 *
 * The arithmetic below is deliberately hand-checkable. Verify it with a pencil,
 * not with the implementation:
 *
 *   gross                                                        10000  ($100.00)
 *   platform rate fee   floor((10000*99000 + 500000)/1e6)   =      990
 *   platform fixed fee                                       =      100
 *   net B = 10000 - 1090                                     =     8910
 *   affiliate  A = floor((8910*400000 + 500000)/1e6)         =     3564   (40% of NET)
 *   remainder  Q = 8910 - 3564                               =     5346
 *   co-producer  floor((5346*600000 + 500000)/1e6)           =     3208   (60% of REMAINDER)
 *   producer residual = 5346 - 3208                          =     2138
 *   conservation: 990 + 100 + 3564 + 3208 + 2138             =    10000  OK
 *
 * Note what this proves: applying the affiliate rate to the GROSS instead of the
 * net would yield 4000, not 3564, and every downstream number would be wrong.
 * That is the specific bug this fixture exists to catch.
 */
import type { GateKind } from "../gates";
import type { SaleFacts } from "../rules";
import { isoInstant, money } from "../primitives";

export const CANONICAL_TENANT_ID = "tnt_demo" as const;
export const CANONICAL_COURSE_ID = "crs_negotiation_essentials" as const;
export const CANONICAL_OPPORTUNITY_ID = "opp_negotiation_pt_br" as const;
export const CANONICAL_EDITION_ID = "edn_negotiation_pt_br_v1" as const;
export const CANONICAL_SEED = 20260908 as const;
export const CANONICAL_DRAWS = 10_000 as const;

/** One sale, exactly as the rules engine should see it. */
export const CANONICAL_SALE_FACTS: SaleFacts = {
  platform: "hotmart",
  productType: "digital_course",
  producerCountry: "US",
  buyerCountry: "BR",
  currency: "USD",
  paymentMethod: "card",
  occurredAt: isoInstant("2026-10-01T12:00:00.000Z"),
  gross: money(10000),
  affiliate: { partyId: "pty_seller_br" },
  coProducers: [{ partyId: "pty_operator", ratePpm: 600_000 }],
};

/** The exact settlement the engine must produce. Order matters. */
export const CANONICAL_SETTLEMENT_LINES = [
  { kind: "platform_fee", code: "hotmart_rate", amount: 990 },
  { kind: "platform_fee", code: "hotmart_fixed", amount: 100 },
  { kind: "affiliate", code: "affiliate_commission", partyId: "pty_seller_br", amount: 3564 },
  { kind: "co_producer", code: "co_producer_share", partyId: "pty_operator", amount: 3208 },
  { kind: "producer", code: "producer_residual", partyId: "pty_rights_holder", amount: 2138 },
] as const;

export const CANONICAL_GROSS_MINOR = 10_000n;
export const CANONICAL_NET_MINOR = 8_910n;
/** What the operator (the co-producer) actually earns from this sale. */
export const CANONICAL_OPERATOR_RECEIPT_MINOR = 3_208n;

/**
 * The operator's own books only. The platform pays the producer and the
 * affiliate directly, so those are not our expenses — they are the explanation
 * of how 3208 arose, and they live in the settlement quote, not the journal.
 * Positive = debit, negative = credit. Must sum to zero, per currency.
 */
export const CANONICAL_SALE_JOURNAL = [
  { account: "receivable", amount: 3208 },
  { account: "revenue", amount: -3208 },
] as const;

/** Reserve: a reclassification of cash. NOT an expense, no contribution impact. */
export const CANONICAL_RESERVE_MINOR = 321n; // 10% of 3208, floor
export const CANONICAL_RESERVE_JOURNAL = [
  { account: "restricted_cash", amount: 321 },
  { account: "cash", amount: -321 },
] as const;

/** A full refund reverses the STORED lines exactly — it never recomputes them. */
export const CANONICAL_REFUND_JOURNAL = [
  { account: "revenue", amount: 3208 },
  { account: "receivable", amount: -3208 },
] as const;

/** Committed edition: every gate must pass in the happy path. */
export const CANONICAL_GATE_EXPECTATIONS: Readonly<Record<GateKind, "pass" | "blocked">> = {
  rights: "pass",
  clearance: "pass",
  channel: "pass",
  compliance: "pass",
  partner: "pass",
  shelf_life: "pass",
};

/**
 * The tier/channel coupling, as one concrete assertion: the Udemy Subscriptions
 * Program requires fully localized materials and a fluent instructor, so a
 * dub-only edition is ineligible there while the same edition is fine on Hotmart.
 */
export const CANONICAL_CHANNEL_MATRIX = [
  { channel: "hotmart_marketplace", tier: "ai_dub", eligible: true },
  { channel: "udemy_subscriptions", tier: "ai_dub", eligible: false },
  { channel: "udemy_subscriptions", tier: "native_record", eligible: true },
] as const;

/**
 * Determinism contract: the same seed must reproduce the same forecast, byte for
 * byte, forever. Wave-1 fills in the expected digest; every later branch asserts it.
 */
export const CANONICAL_FORECAST_CONTRACT = {
  seed: CANONICAL_SEED,
  draws: CANONICAL_DRAWS,
  horizonMonths: 12,
  /** Prospects rank by expected contribution; committed editions by P50. */
  prospectRankingKey: "contributionExpected",
  committedRankingKey: "contributionP50",
  /** Diligence cost is incurred at prospect stage and is ZERO once committed. */
  diligenceIsZeroWhenCommitted: true,
  /** Peak working capital at prospect stage is conditional on rights closing. */
  pwcConditionalOnCloseForProspects: true,
} as const;
