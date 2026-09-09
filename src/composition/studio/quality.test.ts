/**
 * Quality assessment: what each check can see, and what it must never claim.
 *
 * The load-bearing assertions here are negative ones. A check with no inputs must
 * NOT report a pass; the keyword scan must NEVER fail an edition; and the
 * native-reviewer sign-off must stay pending until a NAMED human signs.
 */
import { describe, expect, it } from "vitest";
import {
  FORBIDDEN_CLAIMS_SCOPE_NOTE,
  asId,
  isoDate,
  isoInstant,
  money,
  ppm,
  type AssetClearance,
  type ComplianceSignoff,
  type Course,
  type Edition,
  type LocaleMarket,
  type ProductionTier,
  type Provenance,
  type SourceAsset,
} from "@/contracts";
import { assessQuality, measuredResults, type QualityInput } from "./quality";

const declared: Provenance = { kind: "declared", sourceAsOf: isoDate("2026-09-08") };

const course: Course = {
  id: asId<"Course">("crs_test"),
  title: "Negotiation Essentials",
  instructor: "Marisol Quintanar",
  sourcePlatform: "udemy",
  sourceVersion: "2026.02",
  category: "negotiation",
  decayClass: "slow",
  runtimeMinutes: 400,
  lectureCount: 70,
  reviewCount: 1_000,
  rating: 4.7,
  listPrice: money(9_999),
  existingLocales: ["en"],
  thinLocales: [],
  regulatedClaims: false,
  provenance: declared,
};

const market = (expansionFactor: number): LocaleMarket => ({
  locale: "pt-BR",
  displayName: "Brazilian Portuguese",
  language: "pt",
  country: "BR",
  currency: "BRL",
  expansionFactor,
  learnerPopulation: 1_000,
  ppIndex: 0.33,
  searchDemandIndex: 100,
  demandTrendPpm: ppm(1_000_000),
  nativeCompetitorCount: 1,
  paymentMethods: ["pix"],
  provenance: declared,
});

const edition = (tier: ProductionTier): Edition => ({
  id: asId<"Edition">("edn_test_v1"),
  tenantId: asId<"Tenant">("tnt_demo"),
  opportunityId: asId<"Opportunity">("opp_test"),
  tier,
  channel: "hotmart_marketplace",
  sourceVersion: "2026.02",
  status: "in_production",
});

const asset: SourceAsset = {
  id: "ast_stock",
  courseId: course.id,
  kind: "stock_image",
  description: "Stock photography in the slide deck",
  sublicensable: "unknown",
};

const clearance: AssetClearance = {
  id: asId<"AssetClearance">("clr_stock"),
  tenantId: asId<"Tenant">("tnt_demo"),
  editionId: asId<"Edition">("edn_test_v1"),
  sourceAssetId: "ast_stock",
  status: "cleared",
  provenance: declared,
};

const signoff: ComplianceSignoff = {
  id: asId<"ComplianceSignoff">("sgn_test"),
  tenantId: asId<"Tenant">("tnt_demo"),
  editionId: asId<"Edition">("edn_test_v1"),
  reviewerName: "Beatriz Almeida",
  territory: "BR",
  signedAt: isoInstant("2026-06-20T17:00:00.000Z"),
};

function input(overrides: Partial<QualityInput> = {}): QualityInput {
  return {
    edition: edition("ai_dub"),
    course,
    market: market(1.2),
    stages: [],
    sourceAssets: [asset],
    clearances: [clearance],
    signoff: undefined,
    glossary: {},
    translatedSegments: [],
    scannedTexts: [{ id: "edition title", text: "Negotiation Essentials — pt-BR" }],
    ...overrides,
  };
}

const check = (i: QualityInput, kind: string) =>
  assessQuality(i).checks.find((c) => c.kind === kind);
const unmeasured = (i: QualityInput, kind: string) =>
  assessQuality(i).unmeasured.find((c) => c.kind === kind);

describe("timing fit", () => {
  it("fails when the locale expands the script past the fail threshold", () => {
    const c = check(input({ market: market(1.2) }), "timing_fit");
    expect(c?.result.status).toBe("fail");
    expect(c?.result.measured).toBeCloseTo(1.2, 6);
    expect(c?.result.threshold).toBeCloseTo(1.05, 6);
  });

  it("warns in the band between the two thresholds", () => {
    expect(check(input({ market: market(1.1) }), "timing_fit")?.result.status).toBe("warn");
  });

  it("passes for a locale that does not expand the script", () => {
    expect(check(input({ market: market(0.9) }), "timing_fit")?.result.status).toBe("pass");
  });

  it("names the expansion factor as the reason, and states its programme-level limit", () => {
    const c = check(input({ market: market(1.22) }), "timing_fit");
    expect(c?.inputNote).toContain("1.22");
    expect(c?.scopeNote).toMatch(/PROGRAMME level/);
    expect(c?.scopeNote).toMatch(/no per-segment timings/);
  });

  it("does not apply to an undubbed tier, and says so rather than passing it", () => {
    const i = input({ edition: edition("subtitles") });
    expect(check(i, "timing_fit")).toBeUndefined();
    expect(unmeasured(i, "timing_fit")?.reason).toMatch(/not dubbed/);
  });
});

describe("glossary consistency", () => {
  it("is unmeasured with no glossary — zero violations is not a clean check", () => {
    const i = input();
    expect(check(i, "glossary_consistency")).toBeUndefined();
    const u = unmeasured(i, "glossary_consistency");
    expect(u?.reason).toMatch(/false pass/);
  });

  it("counts violations and names the offending terms when there is a glossary", () => {
    const i = input({
      glossary: { BATNA: "MAAN" },
      translatedSegments: [
        { id: "seg_1", sourceText: "Your BATNA matters", translatedText: "Sua alternativa importa" },
      ],
    });
    const c = check(i, "glossary_consistency");
    expect(c?.result.measured).toBe(1);
    expect(c?.result.findings[0]).toContain("BATNA");
  });
});

describe("clearance completeness", () => {
  it("reports the share of assets carrying a decision", () => {
    const c = check(input(), "clearance_completeness");
    expect(c?.result.measured).toBe(1);
    expect(c?.result.status).toBe("pass");
  });

  it("fails and names the undecided asset", () => {
    const c = check(input({ clearances: [] }), "clearance_completeness");
    expect(c?.result.status).toBe("fail");
    expect(c?.result.findings[0]).toContain("ast_stock");
  });
});

describe("forbidden-claims keyword scan", () => {
  it("warns on a hit and NEVER fails: it matches strings, it does not read meaning", () => {
    const c = check(
      input({
        scannedTexts: [
          { id: "edition title", text: "Guaranteed income from day one" },
          { id: "stage note: store_copy", text: "This course does not promise guaranteed returns" },
        ],
      }),
      "forbidden_claims_keyword",
    );
    expect(c?.result.status).toBe("warn");
    expect(c?.advisoryOnly).toBe(true);
    // The second text REFUTES the claim and still matches. That is the limit.
    expect(c?.result.findings.length).toBeGreaterThan(1);
  });

  it("carries the contract's scope note verbatim", () => {
    expect(check(input(), "forbidden_claims_keyword")?.scopeNote).toBe(FORBIDDEN_CLAIMS_SCOPE_NOTE);
  });

  it("names what it did NOT scan", () => {
    expect(check(input(), "forbidden_claims_keyword")?.inputNote).toMatch(/Store copy/);
  });
});

describe("native reviewer sign-off", () => {
  it("is pending until a named reviewer signs", () => {
    const c = check(input(), "native_reviewer_signoff");
    expect(c?.result.status).toBe("pending");
    expect(measuredResults(assessQuality(input())).some((r) => r.status === "pending")).toBe(true);
  });

  it("passes once a named reviewer has signed, and names them", () => {
    const c = check(input({ signoff }), "native_reviewer_signoff");
    expect(c?.result.status).toBe("pass");
    expect(c?.result.detail).toContain("Beatriz Almeida");
  });

  it("is always measured: an absent sign-off is an answer, not a missing input", () => {
    expect(unmeasured(input(), "native_reviewer_signoff")).toBeUndefined();
  });
});

describe("the assessment as a whole", () => {
  it("only feeds measured checks into launch readiness", () => {
    const assessment = assessQuality(input());
    expect(measuredResults(assessment)).toHaveLength(assessment.checks.length);
    expect(assessment.unmeasured.length).toBeGreaterThan(0);
  });
});
