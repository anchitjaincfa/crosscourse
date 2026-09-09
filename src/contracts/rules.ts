/**
 * Crosscourse — platform rules. FROZEN in Wave 0.
 *
 * Round-4 scope: typed, effective-dated fixtures for exactly two policies —
 * Hotmart settlement arithmetic and Udemy Subscriptions-Program eligibility.
 * There is no generic rules database. Any dimension combination without a
 * matching row FAILS CLOSED when quoting.
 *
 * Fail-closed applies to QUOTING ONLY. On ingestion a missing rule yields a
 * reconciliation result of `unvalidated` and must never reject an authoritative
 * imported transaction.
 */
import type { Channel, ProductionTier } from "./domain";
import type { RuleSnapshotId } from "./domain";
import type { Id, ISODate, ISOInstant, Money, Ppm } from "./primitives";

export type Platform = "hotmart" | "udemy" | "direct";

/** How confident we are that a rule row reflects real published policy. */
export type VerificationStatus = "verified" | "unverified" | "inferred";

export interface RuleSource {
  readonly url: string;
  readonly asOf: ISODate;
  readonly status: VerificationStatus;
  readonly note?: string;
}

export type RoundingMode = "half_up" | "half_even" | "down";

/** A fee charged before any commission is computed. */
export interface FeeSpec {
  readonly code: string;
  readonly label: string;
  /** ppm of the commissionable gross. */
  readonly ratePpm: Ppm;
  /** Flat amount added on top of the rate component. */
  readonly fixed: Money;
  /** Applies only to these payment methods; empty = all. */
  readonly paymentMethods: readonly string[];
  /** Applies only when gross is at or above this threshold; used for tiered fixed fees. */
  readonly minGross?: Money;
}

/**
 * One effective-dated settlement rule. Dimensions are matched EXACTLY.
 * Hotmart's fixed-fee schedule changed on 2026-09-21, so rows are dated.
 */
export interface SettlementRule {
  readonly id: RuleSnapshotId;
  readonly platform: Platform;
  readonly productType: "digital_course";
  readonly producerCountry: string;
  readonly buyerCountry: string;
  readonly currency: string;
  readonly paymentMethod: string;
  readonly effectiveFrom: ISODate;
  readonly effectiveTo?: ISODate;
  readonly rounding: RoundingMode;
  /** Fees deducted BEFORE any commission. */
  readonly preCommissionFees: readonly FeeSpec[];
  /** Affiliate commission rate, applied to the NET (post-fee) amount. */
  readonly affiliateRatePpm: Ppm;
  /** Refund guarantee window offered on this platform, in days. */
  readonly refundWindowDays: number;
  /** Chargeback reserve: share of settled cash held, and for how long. */
  readonly reserveRatePpm: Ppm;
  readonly reserveHoldDays: number;
  /** Days from order to cash settlement. */
  readonly settlementLagDays: number;
  readonly source: RuleSource;
}

/** Whether a channel will accept an edition produced at a given tier. */
export interface ChannelEligibilityRule {
  readonly id: Id<"ChannelRule">;
  readonly channel: Channel;
  readonly effectiveFrom: ISODate;
  readonly effectiveTo?: ISODate;
  /** Tiers this channel accepts. Typed, so a typo in a rule row is a compile
   *  error rather than a silent rejection of every edition. */
  readonly acceptedTiers: readonly ProductionTier[];
  /** Extra conditions the operator must satisfy (declared, not verified). */
  readonly requirements: readonly string[];
  readonly source: RuleSource;
}

export interface PlatformRuleSnapshot {
  readonly id: RuleSnapshotId;
  readonly version: string;
  readonly settlement: readonly SettlementRule[];
  readonly channelEligibility: readonly ChannelEligibilityRule[];
}

/* ------------------------------------------------------------ settlement */

/** The facts of one sale, as the platform would report or predict them. */
export interface SaleFacts {
  readonly platform: Platform;
  readonly productType: "digital_course";
  readonly producerCountry: string;
  readonly buyerCountry: string;
  readonly currency: string;
  readonly paymentMethod: string;
  readonly occurredAt: ISOInstant;
  /** Gross offer amount paid by the learner. */
  readonly gross: Money;
  /** Present when an affiliate drove the sale. */
  readonly affiliate?: { readonly partyId: string };
  /** Co-producers take a share of the POST-AFFILIATE remainder. */
  readonly coProducers: readonly { readonly partyId: string; readonly ratePpm: Ppm }[];
}

export type SettlementLineKind = "platform_fee" | "affiliate" | "co_producer" | "producer" | "tax";

export interface SettlementLine {
  readonly kind: SettlementLineKind;
  readonly code: string;
  readonly partyId?: string;
  readonly amount: Money;
}

export interface SettlementQuote {
  readonly ruleSnapshotId: RuleSnapshotId;
  readonly gross: Money;
  readonly net: Money;
  readonly lines: readonly SettlementLine[];
}

/**
 * Settlement order — CORRECTED. An earlier draft of this plan applied the
 * affiliate rate to the gross, which silently misstates every split.
 *
 *   1. platform fees are deducted from the commissionable gross
 *   2. affiliate commission is computed on that NET
 *   3. co-producer commission is computed on the POST-AFFILIATE remainder
 *   4. the producer takes the residual, absorbing all rounding
 *
 * Source: Hotmart billing calculation docs (see corpus rule rows for URLs).
 */
export const SETTLEMENT_ORDER = [
  "platform_fees_on_gross",
  "affiliate_on_net",
  "co_producers_on_post_affiliate_remainder",
  "producer_takes_residual",
] as const;
