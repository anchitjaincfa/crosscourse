/**
 * Crosscourse — rule resolution.
 *
 * Dimensions are matched EXACTLY and rows are effective-dated. There is no
 * fuzzy fallback, no "nearest" rule and no default row: an unmatched
 * combination is an unmatched combination.
 *
 * The two doors, and why there are two:
 *
 *  - `resolveExact` FAILS CLOSED. Quoting a settlement we have no rule for
 *    would be inventing platform behaviour, so it throws `NoRuleError` carrying
 *    the `NO_RULE` refusal code.
 *  - `tryResolve` returns `null` and NEVER throws. This is the ingestion door.
 *    Imported transaction amounts are authoritative; a missing rule must yield
 *    an `unvalidated` reconciliation result, never a rejected import. Wiring
 *    ingestion to `resolveExact` would invert that rule, which is why the
 *    non-throwing variant exists as its own named function rather than as a
 *    flag on the throwing one.
 *
 * Effective dating is half-open: `effectiveFrom <= date < effectiveTo`. A row
 * with no `effectiveTo` is open-ended. Half-open is what makes a schedule
 * change (Hotmart's, on 2026-09-21) unambiguous on the boundary day itself.
 */
import { GATE_REASONS, REFUSAL_REASONS, isoDate, require_ } from "@/contracts";
import type {
  Channel,
  ChannelEligibilityRule,
  GateReasonCode,
  ISODate,
  ISOInstant,
  Platform,
  PlatformRuleSnapshot,
  ProductionTier,
  RefusalReasonCode,
  SettlementRule,
} from "@/contracts";

/** The exact dimensions a settlement rule is keyed on. All six must match. */
export interface SettlementDimensions {
  readonly platform: Platform;
  readonly productType: "digital_course";
  readonly producerCountry: string;
  readonly buyerCountry: string;
  readonly currency: string;
  readonly paymentMethod: string;
}

/** Thrown by `resolveExact` only. Ingestion must use `tryResolve` instead. */
export class NoRuleError extends Error {
  readonly reasonCode: RefusalReasonCode = "NO_RULE";
  readonly dimensions: SettlementDimensions;
  readonly on: ISODate;

  constructor(dimensions: SettlementDimensions, on: ISODate) {
    super(
      `${REFUSAL_REASONS.NO_RULE} (${dimensions.platform}/${dimensions.productType}/` +
        `${dimensions.producerCountry}->${dimensions.buyerCountry}/${dimensions.currency}/` +
        `${dimensions.paymentMethod} on ${on})`,
    );
    this.name = "NoRuleError";
    this.dimensions = dimensions;
    this.on = on;
  }
}

/** The calendar date an instant or date falls on. Validates the shape. */
export const asOfDate = (on: ISOInstant | ISODate): ISODate => isoDate(on.slice(0, 10));

/** Half-open effective window: `effectiveFrom <= date < effectiveTo`. */
export function isEffectiveOn(
  rule: { readonly effectiveFrom: ISODate; readonly effectiveTo?: ISODate },
  date: ISODate,
): boolean {
  if (date < rule.effectiveFrom) return false;
  if (rule.effectiveTo !== undefined && date >= rule.effectiveTo) return false;
  return true;
}

function matchesDimensions(rule: SettlementRule, d: SettlementDimensions): boolean {
  return (
    rule.platform === d.platform &&
    rule.productType === d.productType &&
    rule.producerCountry === d.producerCountry &&
    rule.buyerCountry === d.buyerCountry &&
    rule.currency === d.currency &&
    rule.paymentMethod === d.paymentMethod
  );
}

function candidates(
  snapshot: PlatformRuleSnapshot,
  dimensions: SettlementDimensions,
  date: ISODate,
): readonly SettlementRule[] {
  return snapshot.settlement.filter((r) => matchesDimensions(r, dimensions) && isEffectiveOn(r, date));
}

/**
 * Resolve the one settlement rule for these dimensions on this date.
 *
 * Throws `NoRuleError` when nothing matches, and throws on AMBIGUITY too:
 * overlapping effective windows mean the fixture is wrong, and silently
 * preferring one of them would make the quote depend on array order.
 */
export function resolveExact(
  snapshot: PlatformRuleSnapshot,
  dimensions: SettlementDimensions,
  occurredAt: ISOInstant | ISODate,
): SettlementRule {
  const date = asOfDate(occurredAt);
  const matches = candidates(snapshot, dimensions, date);
  if (matches.length === 0) throw new NoRuleError(dimensions, date);
  require_(
    matches.length === 1,
    `ambiguous settlement rules (${matches.length}) for ${dimensions.platform} on ${date}: ` +
      matches.map((m) => m.id).join(", "),
  );
  const only = matches[0];
  require_(only !== undefined, "resolved rule list is non-empty but indexed to undefined");
  return only;
}

/**
 * The INGESTION door. Returns `null` for a missing OR ambiguous rule and never
 * throws — including on a malformed date, which a hostile import file can
 * contain. A caller on the import path turns `null` into `unvalidated`.
 */
export function tryResolve(
  snapshot: PlatformRuleSnapshot,
  dimensions: SettlementDimensions,
  occurredAt: ISOInstant | ISODate,
): SettlementRule | null {
  try {
    return resolveExact(snapshot, dimensions, occurredAt);
  } catch {
    return null;
  }
}

/* ------------------------------------------------------- channel eligibility */

export interface ChannelEligibility {
  readonly channel: Channel;
  readonly tier: ProductionTier;
  readonly eligible: boolean;
  /** Always one of `CHANNEL_OK`, `CHANNEL_TIER_REJECTED`, `CHANNEL_NO_RULE`. */
  readonly reasonCode: GateReasonCode;
  readonly reason: string;
  readonly ruleId?: string;
  /** Declared conditions the operator must satisfy. Declared, never verified. */
  readonly requirements: readonly string[];
}

/**
 * Will this channel accept an edition produced at this tier, on this date?
 *
 * No rule on file is NOT eligibility. It resolves to `CHANNEL_NO_RULE` and
 * `eligible: false`, because "we have no idea" and "yes" are different answers
 * and only one of them should let an edition launch.
 *
 * This never throws: an unresolvable date degrades to `CHANNEL_NO_RULE`.
 */
export function resolveChannelEligibility(
  snapshot: PlatformRuleSnapshot,
  channel: Channel,
  tier: ProductionTier,
  on: ISOInstant | ISODate,
): ChannelEligibility {
  let rule: ChannelEligibilityRule | undefined;
  try {
    const date = asOfDate(on);
    const matches = snapshot.channelEligibility.filter(
      (r) => r.channel === channel && isEffectiveOn(r, date),
    );
    rule = matches.length === 1 ? matches[0] : undefined;
  } catch {
    rule = undefined;
  }

  if (rule === undefined) {
    return {
      channel,
      tier,
      eligible: false,
      reasonCode: "CHANNEL_NO_RULE",
      reason: GATE_REASONS.CHANNEL_NO_RULE,
      requirements: [],
    };
  }

  const eligible = rule.acceptedTiers.includes(tier);
  return {
    channel,
    tier,
    eligible,
    reasonCode: eligible ? "CHANNEL_OK" : "CHANNEL_TIER_REJECTED",
    reason: eligible ? GATE_REASONS.CHANNEL_OK : GATE_REASONS.CHANNEL_TIER_REJECTED,
    ruleId: rule.id,
    requirements: rule.requirements,
  };
}
