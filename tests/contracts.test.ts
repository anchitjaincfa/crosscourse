/**
 * Wave-0 contract self-tests.
 *
 * These do not test an implementation — none exists yet. They assert that the
 * FROZEN vocabulary is internally consistent and that the canonical fixture's
 * arithmetic is right, so that when eight agents start building against it they
 * are all building against something true.
 */
import { describe, expect, it } from "vitest";
import {
  ACCOUNT_CODES, GATE_KINDS, GATE_REASONS, PIPELINE_STAGES, PPM_ONE,
  PRODUCTION_TIERS, RIGHT_KINDS, ROLE_CAPABILITIES, TIER_REQUIRED_RIGHTS,
  addMoney, audienceScope, can, formatMoney, fromMinor, money, sumMoney,
  toMinor, transactionKeyString, asId,
} from "@/contracts";
import type { AuthContext } from "@/contracts";
import * as canonical from "@/contracts/fixtures/canonical-lifecycle";

/** The rounding rule the whole product uses. Half-up on non-negative amounts. */
const R = (x: bigint, ppm: bigint): bigint => (x * ppm + 500_000n) / 1_000_000n;

describe("money primitives", () => {
  it("round-trips minor units without floating point", () => {
    expect(toMinor(money(10_000))).toBe(10_000n);
    expect(fromMinor(3_208n).minor).toBe("3208");
    expect(money("-1250").minor).toBe("-1250");
  });

  it("rejects non-integer minor units", () => {
    expect(() => money(19.99)).toThrow();
    expect(() => money("19.99")).toThrow();
  });

  it("refuses to add across currencies", () => {
    expect(() => addMoney(money(1, "USD"), money(1, "BRL"))).toThrow(/currency mismatch/);
  });

  it("formats for display only", () => {
    expect(formatMoney(money(10_000))).toBe("$100.00");
    expect(formatMoney(money(-1_250))).toBe("-$12.50");
    expect(formatMoney(money(123_456_789))).toBe("$1,234,567.89");
  });
});

/**
 * The settlement arithmetic, computed here from first principles. If an
 * implementation ever disagrees with this block, the implementation is wrong.
 *
 * The bug this exists to catch: applying the affiliate rate to the GROSS rather
 * than the post-fee NET. That yields 4000 instead of 3564 and silently
 * misstates every downstream number.
 */
describe("canonical settlement", () => {
  const GROSS = canonical.CANONICAL_GROSS_MINOR;

  it("deducts platform fees, then pays the affiliate on the NET", () => {
    const rateFee = R(GROSS, 99_000n);
    const fixedFee = 100n;
    expect(rateFee).toBe(990n);

    const net = GROSS - rateFee - fixedFee;
    expect(net).toBe(canonical.CANONICAL_NET_MINOR);
    expect(net).toBe(8_910n);

    const affiliate = R(net, 400_000n);
    expect(affiliate).toBe(3_564n);
    // The wrong order would give 4000. Assert we are not doing that.
    expect(affiliate).not.toBe(R(GROSS, 400_000n));
  });

  it("pays co-producers on the post-affiliate remainder", () => {
    const remainder = 8_910n - 3_564n;
    expect(remainder).toBe(5_346n);
    const coProducer = R(remainder, 600_000n);
    expect(coProducer).toBe(canonical.CANONICAL_OPERATOR_RECEIPT_MINOR);
    expect(coProducer).toBe(3_208n);
  });

  it("gives the producer the residual, so nothing is lost to rounding", () => {
    const producer = 5_346n - 3_208n;
    expect(producer).toBe(2_138n);
  });

  it("conserves value: the lines sum to exactly the gross", () => {
    const total = canonical.CANONICAL_SETTLEMENT_LINES.reduce(
      (acc, l) => acc + BigInt(l.amount), 0n,
    );
    expect(total).toBe(GROSS);
  });

  it("matches the fixture line for line", () => {
    const byCode = Object.fromEntries(
      canonical.CANONICAL_SETTLEMENT_LINES.map((l) => [l.code, BigInt(l.amount)]),
    );
    expect(byCode["hotmart_rate"]).toBe(R(GROSS, 99_000n));
    expect(byCode["affiliate_commission"]).toBe(R(GROSS - 990n - 100n, 400_000n));
    expect(byCode["co_producer_share"]).toBe(3_208n);
    expect(byCode["producer_residual"]).toBe(2_138n);
  });
});

describe("canonical journals", () => {
  const balances = (postings: readonly { amount: number }[]) =>
    postings.reduce((a, p) => a + p.amount, 0);

  it("balances every journal path to zero", () => {
    expect(balances(canonical.CANONICAL_SALE_JOURNAL)).toBe(0);
    expect(balances(canonical.CANONICAL_RESERVE_JOURNAL)).toBe(0);
    expect(balances(canonical.CANONICAL_REFUND_JOURNAL)).toBe(0);
  });

  it("books only the operator's own position from a sale", () => {
    const receivable = canonical.CANONICAL_SALE_JOURNAL.find((p) => p.account === "receivable");
    expect(BigInt(receivable!.amount)).toBe(canonical.CANONICAL_OPERATOR_RECEIPT_MINOR);
  });

  it("treats a reserve as a reclassification, never an expense", () => {
    const accounts = canonical.CANONICAL_RESERVE_JOURNAL.map((p) => p.account);
    expect(accounts).toContain("restricted_cash");
    expect(accounts).toContain("cash");
    expect(accounts.some((a) => a.endsWith("_expense"))).toBe(false);
  });

  it("reverses a sale exactly, rather than recomputing it", () => {
    const sale = Object.fromEntries(canonical.CANONICAL_SALE_JOURNAL.map((p) => [p.account, p.amount]));
    for (const p of canonical.CANONICAL_REFUND_JOURNAL) {
      expect(p.amount).toBe(-sale[p.account]!);
    }
  });
});

describe("the channel constrains the production tier", () => {
  it("rejects a dub-only edition from a programme requiring full localization", () => {
    const m = canonical.CANONICAL_CHANNEL_MATRIX;
    expect(m.find((r) => r.channel === "udemy_subscriptions" && r.tier === "ai_dub")!.eligible).toBe(false);
    expect(m.find((r) => r.channel === "udemy_subscriptions" && r.tier === "native_record")!.eligible).toBe(true);
    expect(m.find((r) => r.channel === "hotmart_marketplace" && r.tier === "ai_dub")!.eligible).toBe(true);
  });
});

describe("rights are coupled to the production tier", () => {
  it("requires synthetic-voice rights exactly where a synthetic voice is used", () => {
    expect(TIER_REQUIRED_RIGHTS.ai_dub).toContain("synthetic_voice");
    expect(TIER_REQUIRED_RIGHTS.localized_assets).toContain("synthetic_voice");
    expect(TIER_REQUIRED_RIGHTS.subtitles).not.toContain("synthetic_voice");
    expect(TIER_REQUIRED_RIGHTS.native_record).not.toContain("synthetic_voice");
  });

  it("covers every production tier", () => {
    for (const tier of PRODUCTION_TIERS) {
      expect(TIER_REQUIRED_RIGHTS[tier].length).toBeGreaterThan(0);
      for (const r of TIER_REQUIRED_RIGHTS[tier]) expect(RIGHT_KINDS).toContain(r);
    }
  });
});

describe("authorization is a data-layer concern", () => {
  const operator: AuthContext = {
    userId: asId("usr_op"), tenantId: asId("tnt_demo"), role: "operator", displayName: "Operator",
  };
  const holder: AuthContext = {
    userId: asId("usr_rh"), tenantId: asId("tnt_demo"), role: "rights_holder",
    partyId: asId("pty_rights_holder"), displayName: "Rights holder",
  };

  it("only the operator sees every party", () => {
    expect(audienceScope(operator).seesAllParties).toBe(true);
    expect(audienceScope(holder).seesAllParties).toBe(false);
    expect(audienceScope(holder).partyId).toBe("pty_rights_holder");
  });

  it("refuses a party-scoped role with no party", () => {
    expect(() => audienceScope({ ...holder, partyId: undefined })).toThrow(/requires a partyId/);
  });

  it("never grants a counterparty the all-statements capability", () => {
    expect(can(operator, "statement.read.all")).toBe(true);
    expect(can(holder, "statement.read.all")).toBe(false);
    expect(can(holder, "statement.read.own")).toBe(true);
    for (const role of ["rights_holder", "partner"] as const) {
      expect(ROLE_CAPABILITIES[role]).not.toContain("ledger.import");
      expect(ROLE_CAPABILITIES[role]).not.toContain("payout.approve");
    }
  });
});

describe("idempotency", () => {
  it("keys on all six components, not the transaction id alone", () => {
    const base = {
      platformAccount: "acct_1", eventType: "sale", transactionId: "TX-1",
      transactionVersion: "1", currency: "USD", lineId: "L1",
    };
    expect(transactionKeyString(base)).not.toBe(transactionKeyString({ ...base, lineId: "L2" }));
    expect(transactionKeyString(base)).not.toBe(transactionKeyString({ ...base, transactionVersion: "2" }));
    expect(transactionKeyString(base)).toBe(transactionKeyString({ ...base }));
  });
});

describe("vocabulary is internally consistent", () => {
  it("has no duplicate enum members", () => {
    for (const list of [GATE_KINDS, PIPELINE_STAGES, ACCOUNT_CODES, RIGHT_KINDS, PRODUCTION_TIERS]) {
      expect(new Set(list).size).toBe(list.length);
    }
  });

  it("gives every gate both an OK and a failure reason code", () => {
    const codes = Object.keys(GATE_REASONS);
    expect(codes.filter((c) => c.endsWith("_OK")).length).toBe(GATE_KINDS.length);
    expect(codes.length).toBeGreaterThan(GATE_KINDS.length);
  });

  it("fixes ppm at one million", () => {
    expect(PPM_ONE).toBe(1_000_000);
    expect(sumMoney([money(600_000), money(400_000)]).minor).toBe(String(PPM_ONE));
  });
});
