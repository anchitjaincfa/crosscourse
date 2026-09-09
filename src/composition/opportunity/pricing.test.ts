/**
 * Fail-closed pricing, and the waterfall order that must never drift.
 *
 * The canonical fixture is immutable and hand-checkable. Quoting one sale
 * through the resolved rule must reproduce it exactly, because the bug this
 * whole product corrects — paying the affiliate on the GROSS instead of the net
 * — is invisible on screen and pays 4000 where 3564 is correct.
 */
import { describe, expect, it } from "vitest";
import { asId, canonical, isoDate, money, type Partner } from "@/contracts";
import {
  DEFAULT_CO_PRODUCER_PPM,
  OPERATOR_PARTY_ID,
  PLATFORM_BY_CHANNEL,
  affiliateFor,
  describeDimensions,
  dimensionsFor,
  resolvePricingBasis,
  waterfallFor,
} from "./pricing";

const CANONICAL_DATE = isoDate("2026-10-01");

describe("resolvePricingBasis", () => {
  it("resolves the one dimension tuple that has a rule on file", () => {
    const basis = resolvePricingBasis({
      channel: "hotmart_marketplace",
      buyerCountry: "BR",
      on: CANONICAL_DATE,
    });
    expect(basis.ok).toBe(true);
    if (!basis.ok) throw new Error("unreachable");
    expect(basis.value.rule.buyerCountry).toBe("BR");
    expect(basis.value.channelAssumed).toBe(false);
  });

  it("REFUSES with NO_RULE rather than substituting another territory's schedule", () => {
    const basis = resolvePricingBasis({
      channel: "hotmart_marketplace",
      buyerCountry: "JP",
      on: CANONICAL_DATE,
    });
    expect(basis.ok).toBe(false);
    if (basis.ok) throw new Error("unreachable");
    expect(basis.refusedBecause).toBe("NO_RULE");
    expect(basis.detail).toContain("JP");
  });

  it("refuses a channel whose platform has no settlement rule at all", () => {
    const basis = resolvePricingBasis({
      channel: "udemy_subscriptions",
      buyerCountry: "BR",
      on: CANONICAL_DATE,
    });
    expect(basis.ok).toBe(false);
  });

  it("marks the marketplace basis as ASSUMED when there is no edition yet", () => {
    const basis = resolvePricingBasis({ buyerCountry: "BR", on: CANONICAL_DATE });
    expect(basis.ok).toBe(true);
    if (!basis.ok) throw new Error("unreachable");
    expect(basis.value.channelAssumed).toBe(true);
  });

  it("maps every channel onto a platform", () => {
    expect(PLATFORM_BY_CHANNEL.hotmart_marketplace).toBe("hotmart");
    expect(PLATFORM_BY_CHANNEL.udemy_subscriptions).toBe("udemy");
    expect(PLATFORM_BY_CHANNEL.udemy_marketplace).toBe("udemy");
    expect(PLATFORM_BY_CHANNEL.direct).toBe("direct");
  });

  it("names the missing dimensions so a reader can act on the refusal", () => {
    const text = describeDimensions(
      dimensionsFor({ channel: "hotmart_marketplace", buyerCountry: "TR", on: CANONICAL_DATE }),
    );
    expect(text).toContain("hotmart");
    expect(text).toContain("TR");
    expect(text).toContain("USD");
  });
});

describe("the settlement waterfall", () => {
  it("reproduces the canonical sale to the minor unit", () => {
    const basis = resolvePricingBasis({
      channel: "hotmart_marketplace",
      buyerCountry: "BR",
      on: CANONICAL_DATE,
    });
    if (!basis.ok) throw new Error("expected a rule for the canonical dimensions");

    const view = waterfallFor(
      basis.value,
      {
        affiliatePartyId: canonical.CANONICAL_SALE_FACTS.affiliate?.partyId ?? "",
        coProducerPpm: DEFAULT_CO_PRODUCER_PPM,
      },
      money(canonical.CANONICAL_GROSS_MINOR),
      canonical.CANONICAL_SALE_FACTS.occurredAt,
    );

    expect(view.gross.minor).toBe(String(canonical.CANONICAL_GROSS_MINOR));
    expect(view.net.minor).toBe(String(canonical.CANONICAL_NET_MINOR));
    expect(view.platformFees.minor).toBe("1090");
    // On the NET (8910), not the gross: 3564, never 4000.
    expect(view.affiliate.minor).toBe("3564");
    expect(view.coProducers.minor).toBe("3208");
    expect(view.producerResidual.minor).toBe("2138");
    expect(view.operatorReceipt.minor).toBe(String(canonical.CANONICAL_OPERATOR_RECEIPT_MINOR));
  });

  it("decomposes the gross exactly — the lines conserve it", () => {
    const basis = resolvePricingBasis({
      channel: "hotmart_marketplace",
      buyerCountry: "BR",
      on: CANONICAL_DATE,
    });
    if (!basis.ok) throw new Error("unreachable");
    const view = waterfallFor(
      basis.value,
      { affiliatePartyId: "pty_seller_br", coProducerPpm: DEFAULT_CO_PRODUCER_PPM },
      money(10_000n),
      canonical.CANONICAL_SALE_FACTS.occurredAt,
    );
    const sum =
      BigInt(view.platformFees.minor) +
      BigInt(view.affiliate.minor) +
      BigInt(view.coProducers.minor) +
      BigInt(view.producerResidual.minor);
    expect(sum).toBe(BigInt(view.gross.minor));
  });

  it("has no affiliate line when no affiliate drove the sale", () => {
    const basis = resolvePricingBasis({
      channel: "hotmart_marketplace",
      buyerCountry: "BR",
      on: CANONICAL_DATE,
    });
    if (!basis.ok) throw new Error("unreachable");
    const view = waterfallFor(
      basis.value,
      { coProducerPpm: DEFAULT_CO_PRODUCER_PPM },
      money(10_000n),
      canonical.CANONICAL_SALE_FACTS.occurredAt,
    );
    expect(view.affiliate.minor).toBe("0");
    expect(BigInt(view.coProducers.minor)).toBeGreaterThan(3_208n);
  });

  it("takes the operator's party id and share from the canonical fixture", () => {
    expect(OPERATOR_PARTY_ID).toBe(canonical.CANONICAL_SALE_FACTS.coProducers[0]?.partyId);
    expect(DEFAULT_CO_PRODUCER_PPM).toBe(canonical.CANONICAL_SALE_FACTS.coProducers[0]?.ratePpm);
  });
});

describe("affiliateFor", () => {
  const partner = (over: Partial<Partner>): Partner => ({
    id: asId<"Partner">("ptr_x"),
    tenantId: asId<"Tenant">("tnt_demo"),
    name: "X",
    locale: "pt-BR",
    roles: ["affiliate"],
    contactable: true,
    declaredAudience: 0,
    categoryCredibility: [],
    paymentRails: ["pix"],
    evidence: [],
    ...over,
  });

  it("ignores a partner who cannot be contacted", () => {
    expect(affiliateFor([partner({ contactable: false })])).toBeUndefined();
  });

  it("ignores a partner with neither an affiliate nor a seller role", () => {
    expect(affiliateFor([partner({ roles: ["co_producer"] })])).toBeUndefined();
  });

  it("accepts a declared seller as well as a declared affiliate", () => {
    expect(affiliateFor([partner({ roles: ["seller"] })])?.id).toBe("ptr_x");
  });
});
