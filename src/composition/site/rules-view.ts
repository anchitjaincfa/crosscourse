/**
 * Platform-rule provenance, flattened for display.
 *
 * The rule rows live in the pure engine. `src/app` may not reach into
 * `src/engine`, so this module is the seam: it reads the snapshot once and
 * hands the page plain data with every dimension, the effective window, the
 * source URL, the as-of date and the verification status attached to each row.
 *
 * The verification status is the point of the whole page. `verified` means the
 * number was read off the platform's own published policy. `unverified` means
 * it came from an announcement nobody has confirmed against post-change
 * behaviour. `inferred` means it is a modelling assumption and is not published
 * policy at all. A row that is unverified or inferred says so on its face; a
 * demo that presents a guess as authority is worse than one that shows nothing.
 */
import { CHANNEL_LABEL, TIER_LABEL, type ChannelEligibilityRule, type PlatformRuleSnapshot, type RuleSource, type SettlementRule, type VerificationStatus } from "@/contracts";
import { DEFAULT_RULE_SNAPSHOT } from "@/engine/rules";

export interface FeeLine {
  readonly code: string;
  readonly label: string;
  readonly ratePpm: number;
  readonly fixedMinor: string;
  readonly currency: string;
  readonly minGrossMinor?: string;
  readonly paymentMethods: readonly string[];
}

export interface SettlementRuleView {
  readonly id: string;
  readonly platform: string;
  readonly dimensions: readonly { readonly label: string; readonly value: string }[];
  readonly effectiveFrom: string;
  readonly effectiveTo: string;
  readonly rounding: string;
  readonly fees: readonly FeeLine[];
  readonly affiliateRatePpm: number;
  readonly refundWindowDays: number;
  readonly reserveRatePpm: number;
  readonly reserveHoldDays: number;
  readonly settlementLagDays: number;
  readonly source: RuleSource;
  readonly uncertain: boolean;
}

export interface ChannelRuleView {
  readonly id: string;
  readonly channel: string;
  readonly channelLabel: string;
  readonly effectiveFrom: string;
  readonly effectiveTo: string;
  readonly acceptedTiers: readonly { readonly tier: string; readonly label: string }[];
  readonly rejectedTiers: readonly { readonly tier: string; readonly label: string }[];
  readonly requirements: readonly string[];
  readonly source: RuleSource;
  readonly uncertain: boolean;
}

/** Anything not read off published policy is uncertain and must be labelled. */
export const isUncertain = (status: VerificationStatus): boolean => status !== "verified";

const OPEN_ENDED = "open";

const ALL_TIERS = Object.keys(TIER_LABEL) as (keyof typeof TIER_LABEL)[];

export function settlementRuleView(rule: SettlementRule): SettlementRuleView {
  return {
    id: rule.id,
    platform: rule.platform,
    dimensions: [
      { label: "Platform", value: rule.platform },
      { label: "Product type", value: rule.productType },
      { label: "Producer country", value: rule.producerCountry },
      { label: "Buyer country", value: rule.buyerCountry },
      { label: "Currency", value: rule.currency },
      { label: "Payment method", value: rule.paymentMethod },
    ],
    effectiveFrom: rule.effectiveFrom,
    effectiveTo: rule.effectiveTo ?? OPEN_ENDED,
    rounding: rule.rounding,
    fees: rule.preCommissionFees.map((fee) => ({
      code: fee.code,
      label: fee.label,
      ratePpm: fee.ratePpm,
      fixedMinor: fee.fixed.minor,
      currency: fee.fixed.currency,
      minGrossMinor: fee.minGross?.minor,
      paymentMethods: fee.paymentMethods,
    })),
    affiliateRatePpm: rule.affiliateRatePpm,
    refundWindowDays: rule.refundWindowDays,
    reserveRatePpm: rule.reserveRatePpm,
    reserveHoldDays: rule.reserveHoldDays,
    settlementLagDays: rule.settlementLagDays,
    source: rule.source,
    uncertain: isUncertain(rule.source.status),
  };
}

export function channelRuleView(rule: ChannelEligibilityRule): ChannelRuleView {
  const accepted = new Set<string>(rule.acceptedTiers);
  return {
    id: rule.id,
    channel: rule.channel,
    channelLabel: CHANNEL_LABEL[rule.channel],
    effectiveFrom: rule.effectiveFrom,
    effectiveTo: rule.effectiveTo ?? OPEN_ENDED,
    acceptedTiers: ALL_TIERS.filter((t) => accepted.has(t)).map((t) => ({ tier: t, label: TIER_LABEL[t] })),
    rejectedTiers: ALL_TIERS.filter((t) => !accepted.has(t)).map((t) => ({ tier: t, label: TIER_LABEL[t] })),
    requirements: rule.requirements,
    source: rule.source,
    uncertain: isUncertain(rule.source.status),
  };
}

export interface RuleProvenanceView {
  readonly snapshotId: string;
  readonly version: string;
  readonly settlement: readonly SettlementRuleView[];
  readonly channels: readonly ChannelRuleView[];
  readonly counts: Readonly<Record<VerificationStatus, number>>;
  /** Channels with no eligibility row on file at all. */
  readonly channelsWithoutRule: readonly { readonly channel: string; readonly label: string }[];
}

export function ruleProvenanceView(
  snapshot: PlatformRuleSnapshot = DEFAULT_RULE_SNAPSHOT,
): RuleProvenanceView {
  const settlement = snapshot.settlement.map(settlementRuleView);
  const channels = snapshot.channelEligibility.map(channelRuleView);

  const counts: Record<VerificationStatus, number> = { verified: 0, unverified: 0, inferred: 0 };
  for (const row of [...snapshot.settlement, ...snapshot.channelEligibility]) {
    counts[row.source.status] += 1;
  }

  const covered = new Set(snapshot.channelEligibility.map((c) => c.channel));
  const channelsWithoutRule = (Object.keys(CHANNEL_LABEL) as (keyof typeof CHANNEL_LABEL)[])
    .filter((c) => !covered.has(c))
    .map((c) => ({ channel: c, label: CHANNEL_LABEL[c] }));

  return {
    snapshotId: snapshot.id,
    version: snapshot.version,
    settlement,
    channels,
    counts,
    channelsWithoutRule,
  };
}

/**
 * The two fail-closed sentences, kept together because they are easy to
 * conflate and getting them the wrong way round breaks the ledger's core rule.
 */
export const QUOTING_FAILS_CLOSED =
  "Quoting fails closed. A dimension combination with no matching row produces no quote at all, " +
  "rather than a quote computed from the nearest row that happened to be on file.";

export const IMPORT_NEVER_FAILS_CLOSED =
  "Import does not. An imported transaction amount is authoritative: if no rule matches, the row " +
  "reconciles as unvalidated and is still accepted. A missing rule must never reject an " +
  "authoritative transaction, and an engine that throws is treated as a missing rule for the same " +
  "reason.";
