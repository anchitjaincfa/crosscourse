import { describe, expect, it } from "vitest";
import { asId, isoInstant, money } from "@/contracts";
import { runForecast } from "./index";
import { canonicalJson, digest, forecastInputPayload, freezeForecast, verifySnapshot } from "./snapshot";
import { TEST_RULE, testPorts, testRequest } from "./testkit";

describe("canonical JSON", () => {
  it("orders keys stably regardless of construction order", () => {
    expect(canonicalJson({ b: 1, a: 2 })).toBe('{"a":2,"b":1}');
    expect(canonicalJson({ a: 2, b: 1 })).toBe(canonicalJson({ b: 1, a: 2 }));
    expect(canonicalJson({ z: { y: 1, x: 2 }, a: [3, { d: 1, c: 2 }] })).toBe(
      '{"a":[3,{"c":2,"d":1}],"z":{"x":2,"y":1}}',
    );
  });

  it("has no whitespace variance and renders bigint exactly", () => {
    expect(canonicalJson({ minor: 12345678901234567890n })).toBe('{"minor":"12345678901234567890"}');
    expect(canonicalJson([1, 2, 3])).toBe("[1,2,3]");
  });

  it("omits undefined but keeps null", () => {
    expect(canonicalJson({ a: undefined, b: null })).toBe('{"b":null}');
  });

  it("refuses to freeze a non-finite number", () => {
    expect(() => canonicalJson({ a: Number.NaN })).toThrow();
    expect(() => canonicalJson({ a: Number.POSITIVE_INFINITY })).toThrow();
  });

  it("preserves array order", () => {
    expect(canonicalJson([{ b: 1 }, { a: 1 }])).toBe('[{"b":1},{"a":1}]');
  });
});

describe("digest", () => {
  it("is a stable SHA-256 hex over the two canonical strings", () => {
    const d = digest("a", "b");
    expect(d).toMatch(/^[0-9a-f]{64}$/);
    expect(digest("a", "b")).toBe(d);
    expect(digest("b", "a")).not.toBe(d);
    // The separator matters: without it, ("ab","") and ("a","b") would collide.
    expect(digest("ab", "")).not.toBe(digest("a", "b"));
  });
});

describe("freezing", () => {
  const request = testRequest({ draws: 200 });
  const result = runForecast(request, testPorts);
  const snapshot = freezeForecast({
    id: asId<"ForecastSnapshot">("fcs_1"),
    request,
    result,
    rule: TEST_RULE,
    frozenAt: isoInstant("2026-09-08T12:00:00.000Z"),
  });

  it("stamps the frozen horizon and versions", () => {
    expect(snapshot.asOf).toBe("2026-09-08");
    expect(snapshot.horizonEnd).toBe("2027-09-08");
    expect(snapshot.engineVersion).toMatch(/^\d+\.\d+\.\d+$/);
    expect(verifySnapshot(snapshot)).toBe(true);
  });

  it("is immutable: a later corpus or rule edit cannot change it", () => {
    const editedRule = { ...TEST_RULE, affiliateRatePpm: 500_000, reserveRatePpm: 0 };
    const later = freezeForecast({
      id: asId<"ForecastSnapshot">("fcs_2"),
      request,
      result: runForecast(request, {
        ...testPorts,
        settlement: { ...testPorts.settlement, rule: editedRule },
      }),
      rule: editedRule,
      frozenAt: isoInstant("2026-10-08T12:00:00.000Z"),
    });
    // The new snapshot differs; the stored one is untouched, digest included.
    expect(later.sha256).not.toBe(snapshot.sha256);
    expect(verifySnapshot(snapshot)).toBe(true);
    expect(snapshot.result.contributionP50.minor).toBe(result.contributionP50.minor);
    expect(digest(snapshot.inputCanonicalJson, snapshot.ruleCanonicalJson)).toBe(snapshot.sha256);
  });

  it("hashes the arithmetic, not the record identity", () => {
    const elsewhere = {
      ...request,
      opportunityId: asId<"Opportunity">("opp_other"),
      tenantId: asId<"Tenant">("tnt_other"),
    };
    expect(canonicalJson(forecastInputPayload(elsewhere))).toBe(
      canonicalJson(forecastInputPayload(request)),
    );
  });

  it("changes when an assumption changes", () => {
    const dearer = testRequest({ draws: 200, costs: { setup: money(999_999) } });
    expect(canonicalJson(forecastInputPayload(dearer))).not.toBe(
      canonicalJson(forecastInputPayload(request)),
    );
  });
});
