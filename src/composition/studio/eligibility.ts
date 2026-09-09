/**
 * TIER × CHANNEL — one decision, not two.
 *
 * A production tier is not a quality setting and a channel is not a shelf. The
 * Udemy Subscriptions Programme requires content fully localized into the
 * target language, taught by a fluent or native instructor, so `subtitles` and
 * `ai_dub` are INELIGIBLE there while Hotmart's marketplace accepts every tier.
 * Choosing "AI dub" therefore chooses a set of channels, and choosing the
 * subscriptions programme chooses a production budget.
 *
 * The verdict comes from `resolveChannelEligibility` in `src/engine/rules`; this
 * module adds only the thing the engine deliberately does not return — the rule
 * ROW behind the verdict, so its `source`, `asOf` and `verificationStatus` can be
 * rendered next to it. An unverified or inferred rule must say so on its face:
 * "accepts all tiers" recorded as the ABSENCE of a published restriction is not
 * the same claim as a published permission, and a surface that presents the two
 * identically is inventing authority.
 *
 * A channel with NO rule on file is not eligible. "We have no idea" and "yes"
 * are different answers and only one of them may let an edition launch.
 */
import {
  CHANNEL_LABEL,
  PRODUCTION_TIERS,
  TIER_LABEL,
  type Channel,
  type ChannelEligibilityRule,
  type GateReasonCode,
  type ISODate,
  type ProductionTier,
  type RuleSource,
} from "@/contracts";
import { DEFAULT_RULE_SNAPSHOT, isEffectiveOn, resolveChannelEligibility } from "@/engine/rules";

/** Derived from the contract's label map so this list can never drift from it. */
export const CHANNELS: readonly Channel[] = Object.keys(CHANNEL_LABEL) as Channel[];

export interface EligibilityCell {
  readonly tier: ProductionTier;
  readonly tierLabel: string;
  readonly channel: Channel;
  readonly channelLabel: string;
  readonly eligible: boolean;
  readonly reasonCode: GateReasonCode;
  readonly reason: string;
  /** Declared conditions the operator must satisfy. Declared, never verified. */
  readonly requirements: readonly string[];
  readonly ruleId: string | undefined;
  /** Absent when no rule row is on file for this channel on this date. */
  readonly source: RuleSource | undefined;
  /** True for the pair this edition has actually chosen. */
  readonly current: boolean;
}

export interface ChannelRuleRow {
  readonly channel: Channel;
  readonly channelLabel: string;
  readonly rule: ChannelEligibilityRule | undefined;
}

export interface EligibilityMatrix {
  readonly tiers: readonly ProductionTier[];
  readonly channels: readonly Channel[];
  readonly cells: readonly EligibilityCell[];
  /** The edition's own pair. Always present in `cells` too. */
  readonly current: EligibilityCell;
  /** One row per channel, so an unverified source can be shown once, not sixteen times. */
  readonly rules: readonly ChannelRuleRow[];
  readonly asOf: ISODate;
}

/** The rule row behind a verdict, so its provenance can be rendered. */
export function channelRuleOn(channel: Channel, on: ISODate): ChannelEligibilityRule | undefined {
  const matches = DEFAULT_RULE_SNAPSHOT.channelEligibility.filter(
    (r) => r.channel === channel && isEffectiveOn(r, on),
  );
  return matches.length === 1 ? matches[0] : undefined;
}

export function eligibilityCell(
  tier: ProductionTier,
  channel: Channel,
  on: ISODate,
  current: boolean,
): EligibilityCell {
  const verdict = resolveChannelEligibility(DEFAULT_RULE_SNAPSHOT, channel, tier, on);
  const rule = channelRuleOn(channel, on);
  return {
    tier,
    tierLabel: TIER_LABEL[tier],
    channel,
    channelLabel: CHANNEL_LABEL[channel],
    eligible: verdict.eligible,
    reasonCode: verdict.reasonCode,
    reason: verdict.reason,
    requirements: verdict.requirements,
    ruleId: verdict.ruleId,
    source: rule?.source,
    current,
  };
}

/** The whole tier × channel grid for one edition, on one date. */
export function eligibilityMatrix(
  currentTier: ProductionTier,
  currentChannel: Channel,
  on: ISODate,
): EligibilityMatrix {
  const cells: EligibilityCell[] = [];
  for (const tier of PRODUCTION_TIERS) {
    for (const channel of CHANNELS) {
      cells.push(
        eligibilityCell(tier, channel, on, tier === currentTier && channel === currentChannel),
      );
    }
  }
  const current =
    cells.find((c) => c.current) ?? eligibilityCell(currentTier, currentChannel, on, true);

  return {
    tiers: PRODUCTION_TIERS,
    channels: CHANNELS,
    cells,
    current,
    rules: CHANNELS.map((channel) => ({
      channel,
      channelLabel: CHANNEL_LABEL[channel],
      rule: channelRuleOn(channel, on),
    })),
    asOf: on,
  };
}

/** Channels that would accept the edition's CURRENT tier. The real question. */
export const channelsAcceptingTier = (
  matrix: EligibilityMatrix,
  tier: ProductionTier,
): readonly EligibilityCell[] => matrix.cells.filter((c) => c.tier === tier && c.eligible);

/** Tiers the edition's CURRENT channel would accept. The other half of it. */
export const tiersAcceptedByChannel = (
  matrix: EligibilityMatrix,
  channel: Channel,
): readonly EligibilityCell[] => matrix.cells.filter((c) => c.channel === channel && c.eligible);

/**
 * Whether any rule behind this matrix is unverified or inferred. Surfaces
 * render a warning off this rather than each deciding for themselves.
 */
export const hasUncertainRule = (matrix: EligibilityMatrix): boolean =>
  matrix.rules.some((r) => r.rule !== undefined && r.rule.source.status !== "verified");
