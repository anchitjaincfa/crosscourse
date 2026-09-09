/**
 * THE PRICING BASIS — resolving a settlement rule before anything is forecast.
 *
 * A forecast turns an order into an operator receipt, and that arithmetic lives
 * in `src/engine/rules`. The forecast engine takes it as an injected
 * `SettlementPort` whose contract is explicit: "Resolving it is the caller's
 * job: quoting FAILS CLOSED, so if no rule matches the dimensions the caller
 * throws before we are called."
 *
 * This module is that caller. It resolves EXACT dimensions and, when nothing
 * matches, refuses with `NO_RULE` from the shared registry instead of
 * substituting a rule from somewhere else. Applying Brazil's fee schedule to a
 * Japanese edition would produce a confident number that is simply wrong, and
 * would be invisible on screen — precisely the failure the fail-closed rule
 * exists to prevent.
 *
 * SCOPE, stated plainly because it shapes the whole desk: the rule file on this
 * branch covers exactly one dimension tuple —
 * `hotmart / digital_course / US -> BR / USD / card`. Every opportunity in a
 * different buyer country is therefore UNPRICED, and says so.
 *
 * Money never touches a float here: the waterfall is quoted through the rules
 * engine in bigint minor units.
 */
import {
  CHANNEL_LABEL,
  REPORTING_CURRENCY,
  canonical,
  isoInstant,
  money,
  refused,
  type Channel,
  type ISODate,
  type Money,
  type Partner,
  type Platform,
  type Ppm,
  type SaleFacts,
  type SettlementQuote,
  type SettlementRule,
  type WriteOutcome,
} from "@/contracts";
import {
  DEFAULT_RULE_SNAPSHOT,
  quoteUnderRule,
  tryResolve,
  type SettlementDimensions,
} from "@/engine/rules";
import type { SettlementPort } from "@/engine/forecast";

/**
 * The operator is a CO-PRODUCER, not the producer. Both the party id and the
 * default share are read off the immutable canonical fixture rather than
 * declared again here: a second copy of "60%" is a second thing to drift.
 */
const CANONICAL_CO_PRODUCER = canonical.CANONICAL_SALE_FACTS.coProducers[0];
export const OPERATOR_PARTY_ID: string = CANONICAL_CO_PRODUCER?.partyId ?? "pty_operator";
export const DEFAULT_CO_PRODUCER_PPM: Ppm = CANONICAL_CO_PRODUCER?.ratePpm ?? 600_000;

/** Declared trading facts, taken from the canonical sale so nothing is invented. */
export const PRODUCER_COUNTRY: string = canonical.CANONICAL_SALE_FACTS.producerCountry;
export const PAYMENT_METHOD: string = canonical.CANONICAL_SALE_FACTS.paymentMethod;

/**
 * The channel names a platform. A prospect with no edition yet has no channel,
 * so the caller passes `undefined` and gets the Hotmart marketplace basis with
 * that assumption surfaced on screen — it is the only platform with a
 * settlement rule on file, and pretending otherwise would hide the choice.
 */
export const PLATFORM_BY_CHANNEL: Readonly<Record<Channel, Platform>> = {
  hotmart_marketplace: "hotmart",
  udemy_subscriptions: "udemy",
  udemy_marketplace: "udemy",
  direct: "direct",
};

export const ASSUMED_CHANNEL: Channel = "hotmart_marketplace";

export interface PricingBasisRequest {
  /** Undefined when the opportunity has no edition yet. */
  readonly channel?: Channel;
  /** ISO 3166-1 alpha-2 of the market, from `LocaleMarket.country`. */
  readonly buyerCountry: string;
  readonly on: ISODate;
}

export interface PricingBasis {
  readonly dimensions: SettlementDimensions;
  readonly rule: SettlementRule;
  readonly channel: Channel;
  readonly channelLabel: string;
  /** True when no edition exists and the marketplace basis was assumed. */
  readonly channelAssumed: boolean;
}

export const dimensionsFor = (request: PricingBasisRequest): SettlementDimensions => ({
  platform: PLATFORM_BY_CHANNEL[request.channel ?? ASSUMED_CHANNEL],
  productType: "digital_course",
  producerCountry: PRODUCER_COUNTRY,
  buyerCountry: request.buyerCountry,
  currency: REPORTING_CURRENCY,
  paymentMethod: PAYMENT_METHOD,
});

export const describeDimensions = (d: SettlementDimensions): string =>
  `${d.platform} / ${d.productType} / ${d.producerCountry} → ${d.buyerCountry} / ${d.currency} / ${d.paymentMethod}`;

/**
 * Resolve the one settlement rule this forecast may be priced against.
 *
 * Returns a refusal rather than throwing, so a surface can render the missing
 * dimensions instead of a stack trace. The reason code is `NO_RULE` from
 * `REFUSAL_REASONS` — no new vocabulary.
 */
export function resolvePricingBasis(request: PricingBasisRequest): WriteOutcome<PricingBasis> {
  const dimensions = dimensionsFor(request);
  const rule = tryResolve(DEFAULT_RULE_SNAPSHOT, dimensions, request.on);
  if (rule === null) {
    return refused<PricingBasis>(
      "NO_RULE",
      `No settlement rule on file for ${describeDimensions(dimensions)} on ${request.on}. ` +
        "This forecast is not priced; nothing was substituted.",
    );
  }
  const channel = request.channel ?? ASSUMED_CHANNEL;
  return {
    ok: true,
    value: {
      dimensions,
      rule,
      channel,
      channelLabel: CHANNEL_LABEL[channel],
      channelAssumed: request.channel === undefined,
    },
  };
}

export interface SaleShape {
  /** Party id of the affiliate that drove the sale, when one is declared. */
  readonly affiliatePartyId?: string;
  /** The operator's co-producer share of the post-affiliate remainder. */
  readonly coProducerPpm: Ppm;
}

/**
 * A partner's id IS its party id in this corpus (`rows.ts` resolves party
 * identity straight off `Partner.id`). The affiliate is the first contactable
 * partner in the locale that declares an affiliate or seller role; when there
 * is none, the sale simply has no affiliate line.
 */
export function affiliateFor(partners: readonly Partner[]): Partner | undefined {
  return partners.find(
    (p) => p.contactable && (p.roles.includes("affiliate") || p.roles.includes("seller")),
  );
}

const factsFor = (
  basis: PricingBasis,
  shape: SaleShape,
  gross: Money,
  occurredAt: string,
): SaleFacts => ({
  platform: basis.dimensions.platform,
  productType: "digital_course",
  producerCountry: basis.dimensions.producerCountry,
  buyerCountry: basis.dimensions.buyerCountry,
  currency: basis.dimensions.currency,
  paymentMethod: basis.dimensions.paymentMethod,
  occurredAt: isoInstant(occurredAt),
  gross,
  ...(shape.affiliatePartyId === undefined
    ? {}
    : { affiliate: { partyId: shape.affiliatePartyId } }),
  coProducers: [{ partyId: OPERATOR_PARTY_ID, ratePpm: shape.coProducerPpm }],
});

/**
 * Bind the resolved rule into the port the forecast engine consumes.
 *
 * The forecast never re-implements the waterfall; it asks this port, which asks
 * `quoteUnderRule`. That is why "affiliate on the gross" cannot reappear here.
 */
export function settlementPort(basis: PricingBasis, shape: SaleShape): SettlementPort {
  return {
    rule: basis.rule,
    quote: (gross, occurredAt) => quoteUnderRule(factsFor(basis, shape, gross, occurredAt), basis.rule),
    operatorPartyId: OPERATOR_PARTY_ID,
  };
}

export interface WaterfallView {
  readonly gross: Money;
  readonly net: Money;
  readonly platformFees: Money;
  readonly affiliate: Money;
  readonly coProducers: Money;
  readonly producerResidual: Money;
  /** The operator's own receipt: the co-producer line carrying its party id. */
  readonly operatorReceipt: Money;
  readonly quote: SettlementQuote;
  readonly affiliatePartyId?: string;
  readonly coProducerPpm: Ppm;
}

/** One sale, decomposed in the frozen order, for `WaterfallBars`. */
export function waterfallFor(
  basis: PricingBasis,
  shape: SaleShape,
  gross: Money,
  occurredAt: string,
): WaterfallView {
  const quote = quoteUnderRule(factsFor(basis, shape, gross, occurredAt), basis.rule);
  let platformFees = 0n;
  let affiliate = 0n;
  let coProducers = 0n;
  let producerResidual = 0n;
  let operatorReceipt = 0n;
  for (const line of quote.lines) {
    const amount = BigInt(line.amount.minor);
    if (line.kind === "platform_fee") platformFees += amount;
    else if (line.kind === "affiliate") affiliate += amount;
    else if (line.kind === "co_producer") coProducers += amount;
    else if (line.kind === "producer") producerResidual += amount;
    if (line.partyId === OPERATOR_PARTY_ID) operatorReceipt += amount;
  }
  return {
    gross: quote.gross,
    net: quote.net,
    platformFees: money(platformFees, quote.gross.currency),
    affiliate: money(affiliate, quote.gross.currency),
    coProducers: money(coProducers, quote.gross.currency),
    producerResidual: money(producerResidual, quote.gross.currency),
    operatorReceipt: money(operatorReceipt, quote.gross.currency),
    quote,
    ...(shape.affiliatePartyId === undefined ? {} : { affiliatePartyId: shape.affiliatePartyId }),
    coProducerPpm: shape.coProducerPpm,
  };
}
