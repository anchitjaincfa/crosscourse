import { describe, expect, it } from "vitest";
import { isoInstant, money, toMinor } from "@/contracts";
import {
  buildContext,
  createWorkspace,
  dayNumber,
  deterministicContribution,
  drawParams,
  HORIZON_MONTHS,
  isoFromDay,
  lagDays,
  monthBoundaries,
  productionCost,
  simulateDraw,
} from "./simulate";
import { createRng } from "./rng";
import { TEST_COSTS, testPorts, testRequest, testQuote, TEST_OPERATOR_PARTY_ID } from "./testkit";

describe("calendar", () => {
  it("round-trips day numbers", () => {
    expect(isoFromDay(dayNumber("2026-09-08"))).toBe("2026-09-08");
  });

  it("freezes the horizon at [asOf, asOf + 12 months)", () => {
    const b = monthBoundaries("2026-09-08", HORIZON_MONTHS);
    expect(b).toHaveLength(HORIZON_MONTHS + 1);
    expect(isoFromDay(b[0] as number)).toBe("2026-09-08");
    expect(isoFromDay(b[12] as number)).toBe("2027-09-08");
    for (let i = 1; i < b.length; i += 1) expect((b[i] as number) > (b[i - 1] as number)).toBe(true);
  });

  it("clamps a month-end asOf into shorter months", () => {
    const b = monthBoundaries("2026-01-31", 2);
    expect(isoFromDay(b[1] as number)).toBe("2026-02-28");
    expect(isoFromDay(b[2] as number)).toBe("2026-03-31");
  });
});

describe("production cost", () => {
  it("is sum(quantity * unitRate) + qaHours * qaHourlyRate + assetReplacement", () => {
    expect(productionCost(TEST_COSTS)).toBe(6n * 28_000n + 6n * 4_000n + 24n * 6_500n + 30_000n);
  });
});

describe("lag bounds", () => {
  it("keeps every lag inside [1, windowDays]", () => {
    for (const w of [1, 2, 5, 7, 30, 45, 120, 365]) {
      const days = lagDays(w);
      expect(days.length).toBeGreaterThan(0);
      for (const d of days) {
        expect(d).toBeGreaterThanOrEqual(1);
        expect(d).toBeLessThanOrEqual(w);
      }
    }
    expect(lagDays(0)).toEqual([]);
  });
});

describe("the settlement port", () => {
  it("is the only source of the operator receipt", () => {
    const quote = testQuote(money(3200), isoInstant("2026-09-08T00:00:00.000Z"));
    const operator = quote.lines
      .filter((l) => l.partyId === TEST_OPERATOR_PARTY_ID)
      .reduce((acc, l) => acc + toMinor(l.amount), 0n);
    // Waterfall: fees off gross, affiliate on NET, co-producer on the remainder.
    expect(operator).toBe(1002n);
  });

  it("reproduces the canonical fixture on a $100 sale", () => {
    const quote = testQuote(money(10_000), isoInstant("2026-10-01T12:00:00.000Z"));
    expect(quote.lines.map((l) => toMinor(l.amount))).toEqual([990n, 100n, 3564n, 3208n, 2138n]);
    expect(toMinor(quote.net)).toBe(8910n);
  });
});

describe("draw invariants", () => {
  it("never refunds more than it sold, and never charges back a refunded order", () => {
    const request = testRequest({ draws: 1 });
    const ctx = buildContext(request, testPorts);
    const ws = createWorkspace(ctx);
    const rng = createRng(4242);
    for (let d = 0; d < 400; d += 1) {
      const params = drawParams(rng, ctx.inputs, ctx.maxSlipDays);
      simulateDraw(ctx, params, rng, ws, true);
      for (let m = 0; m < HORIZON_MONTHS; m += 1) {
        const orders = ws.orders[m] as number;
        const refunds = ws.refunded[m] as number;
        const chargebacks = ws.chargedBack[m] as number;
        expect(orders).toBe((ws.paid[m] as number) + (ws.owned[m] as number));
        expect(refunds).toBeLessThanOrEqual(orders);
        expect(chargebacks).toBeLessThanOrEqual(orders - refunds);
        expect(refunds + chargebacks).toBeLessThanOrEqual(orders);
      }
    }
  });

  it("emits no cash event beyond the configured refund/chargeback/reserve tail", () => {
    const request = testRequest({ draws: 1 });
    const ctx = buildContext(request, testPorts);
    const ws = createWorkspace(ctx);
    const rng = createRng(99);
    const lastMonthStart = (ctx.monthStart[HORIZON_MONTHS - 1] as number) - ctx.asOfDay;
    const lastOrderDay = Math.max(lastMonthStart, ctx.maxSlipDays);
    const tail = Math.max(
      ctx.refundWindowDays,
      ctx.chargebackWindowDays,
      ctx.settlementLagDays + ctx.reserveHoldDays,
    );
    for (let d = 0; d < 50; d += 1) {
      const params = drawParams(rng, ctx.inputs, ctx.maxSlipDays);
      simulateDraw(ctx, params, rng, ws, true);
      for (let i = lastOrderDay + tail + 1; i < ctx.tailLen; i += 1) {
        expect(ws.flow[i]).toBe(0n);
      }
    }
  });

  it("a committed forecast with non-zero diligence throws", () => {
    expect(() =>
      buildContext(testRequest({ stage: "committed", costs: { diligence: money(1) } }), testPorts),
    ).toThrow(/diligence/);
  });

  it("reserves reclassify cash and never change contribution", () => {
    const request = testRequest({ draws: 1 });
    const withReserve = buildContext(request, testPorts);
    const withoutReserve = buildContext(request, {
      ...testPorts,
      settlement: { ...testPorts.settlement, rule: { ...testPorts.settlement.rule, reserveRatePpm: 0 } },
    });
    const params = drawParams(createRng(5), withReserve.inputs, withReserve.maxSlipDays);
    const a = simulateDraw(withReserve, params, createRng(5), createWorkspace(withReserve), false);
    const b = simulateDraw(withoutReserve, params, createRng(5), createWorkspace(withoutReserve), false);
    expect(a.contribution).toBe(b.contribution);
    // ... but it does change how much cash the operator must front.
    expect(a.peakWorkingCapital).toBeGreaterThanOrEqual(b.peakWorkingCapital);
  });
});

describe("deterministic evaluation", () => {
  it("uses no randomness at all", () => {
    const ctx = buildContext(testRequest({ draws: 1 }), testPorts);
    const params = drawParams(createRng(1), ctx.inputs, ctx.maxSlipDays);
    const a = deterministicContribution(ctx, params);
    const b = deterministicContribution(ctx, params);
    expect(a).toBe(b);
  });
});
