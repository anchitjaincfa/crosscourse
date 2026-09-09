import { describe, expect, it } from "vitest";
import {
  GRADE_KAPPA,
  asId,
  isoDate,
  isoInstant,
  money,
  type AssumptionSet,
  type Course,
  type Edition,
  type LocaleMarket,
  type Opportunity,
  type Provenance,
  type UncertainInput,
} from "@/contracts";
import { buildOpportunityMemo, memoAssumptionRow, memoIsFullySourced, memoSourceDates } from "./memo";

const provenance = (asOf: string, note?: string): Provenance => ({
  kind: "declared",
  sourceAsOf: isoDate(asOf),
  ...(note === undefined ? {} : { note }),
});

const rateInput: UncertainInput = {
  id: "refund",
  label: "Refund rate",
  kind: "rate",
  mean: 0.055,
  grade: "C",
  provenance: provenance("2026-09-08", "Simulated corpus."),
};

const pertInput: UncertainInput = {
  id: "price",
  label: "Realized price multiple",
  kind: "pert",
  low: 0.45,
  mode: 0.62,
  high: 0.8,
  grade: "A",
  provenance: provenance("2026-08-01"),
};

const fixedInput: UncertainInput = {
  id: "seats",
  label: "Seats per cohort",
  kind: "fixed",
  value: 40,
  grade: "B",
  provenance: provenance("2026-09-08"),
};

const assumptionSet: AssumptionSet = {
  id: asId<"AssumptionSet">("asm_base"),
  tenantId: asId<"Tenant">("tnt_demo"),
  name: "Base",
  version: 3,
  createdAt: isoInstant("2026-09-08T00:00:00.000Z"),
  inputs: [rateInput, pertInput, fixedInput],
  notes: "The default set.",
};

const course: Course = {
  id: asId<"Course">("crs_1"),
  title: "Negotiation Essentials",
  instructor: "Priya Raman",
  sourcePlatform: "udemy",
  sourceVersion: "2026.08",
  category: "business",
  decayClass: "slow",
  runtimeMinutes: 384,
  lectureCount: 62,
  reviewCount: 18_402,
  rating: 4.6,
  listPrice: money(10_000),
  existingLocales: ["en"],
  thinLocales: [],
  regulatedClaims: false,
  provenance: provenance("2026-09-08"),
};

const market: LocaleMarket = {
  locale: "pt-BR",
  displayName: "Brazil (Portuguese)",
  language: "pt",
  country: "BR",
  currency: "USD",
  expansionFactor: 1.19,
  learnerPopulation: 24_000_000,
  ppIndex: 0.42,
  searchDemandIndex: 100,
  demandTrendPpm: 995_000,
  nativeCompetitorCount: 7,
  paymentMethods: ["card"],
  provenance: provenance("2026-09-08"),
};

const opportunity = (stage: Opportunity["stage"]): Opportunity => ({
  id: asId<"Opportunity">("opp_1"),
  tenantId: asId<"Tenant">("tnt_demo"),
  courseId: course.id,
  locale: "pt-BR",
  stage,
  assumptionSetId: assumptionSet.id,
  title: "Negotiation Essentials — pt-BR",
  createdAt: isoInstant("2026-09-01T09:00:00.000Z"),
});

const edition: Edition = {
  id: asId<"Edition">("edn_1"),
  tenantId: asId<"Tenant">("tnt_demo"),
  opportunityId: asId<"Opportunity">("opp_1"),
  tier: "ai_dub",
  channel: "hotmart_marketplace",
  sourceVersion: "2026.08",
  status: "launched",
};

const build = (stage: Opportunity["stage"]) =>
  buildOpportunityMemo({
    opportunity: opportunity(stage),
    course,
    market,
    edition: stage === "committed" ? edition : null,
    assumptionSet,
    snapshot: null,
    generatedAt: "2026-09-09T10:00:00.000Z",
  });

describe("memoAssumptionRow", () => {
  it("reports a rate input's width through Beta concentration, named for that input alone", () => {
    const row = memoAssumptionRow(rateInput);
    expect(row.widthMechanism).toBe("kappa");
    expect(row.widthEffect).toContain(String(GRADE_KAPPA.C));
    expect(row.widthEffect).toContain("not a score for the opportunity");
    expect(row.central).toBe("5.5%");
  });

  it("reports a PERT input's width through the spread multiplier and keeps the declared band", () => {
    const row = memoAssumptionRow(pertInput);
    expect(row.widthMechanism).toBe("spread");
    expect(row.range).toBe("0.450 – 0.800");
    expect(row.widthEffect).toContain("×1.0");
  });

  it("says plainly that a fixed input has no distribution to widen", () => {
    const row = memoAssumptionRow(fixedInput);
    expect(row.widthMechanism).toBe("none");
    expect(row.widthEffect).toContain("no distribution to widen");
  });

  it("carries provenance kind, source date and note onto every row", () => {
    const row = memoAssumptionRow(rateInput);
    expect(row.provenanceKind).toBe("declared");
    expect(row.sourceAsOf).toBe("2026-09-08");
    expect(row.provenanceNote).toBe("Simulated corpus.");
  });
});

describe("buildOpportunityMemo", () => {
  it("ranks a prospect by expected contribution and says why the median is not used", () => {
    const memo = build("prospect");
    expect(memo.rankingKeyLabel).toBe("Expected 12-month contribution");
    expect(memo.rankingKeyReason).toContain("below 0.5");
  });

  it("ranks a committed edition by P50 and refuses the phrase risk-adjusted", () => {
    const memo = build("committed");
    expect(memo.rankingKeyLabel).toBe("P50 12-month contribution");
    expect(memo.rankingKeyReason).toContain("not a risk-adjusted figure");
    expect(memo.tier).toBe("ai_dub");
    expect(memo.channel).toBe("hotmart_marketplace");
  });

  it("renders the prospect gate note instead of reporting a prospect as blocked", () => {
    const memo = build("prospect");
    expect(memo.gateNote).toContain("neither a pass nor a block");
    expect(memo.gateNote).not.toContain("blocked");
  });

  it("says gates never feed a score on a committed memo", () => {
    expect(build("committed").gateNote).toContain("never feed a score");
  });

  it("lists every assumption, and every one of them is sourced", () => {
    const memo = build("committed");
    expect(memo.assumptions).toHaveLength(3);
    expect(memoIsFullySourced(memo)).toBe(true);
    expect(memoSourceDates(memo)).toEqual(["2026-08-01", "2026-09-08"]);
  });

  it("has no freeze block when no snapshot is frozen for the opportunity", () => {
    expect(build("committed").freeze).toBeUndefined();
  });

  it("degrades honestly when the course is not readable in this workspace", () => {
    const memo = buildOpportunityMemo({
      opportunity: opportunity("committed"),
      course: null,
      market: null,
      edition: null,
      assumptionSet: null,
      snapshot: null,
      generatedAt: "2026-09-09T10:00:00.000Z",
    });
    expect(memo.courseTitle).toBe("Course not readable in this workspace");
    expect(memo.marketName).toBe("pt-BR");
    expect(memo.assumptions).toEqual([]);
    expect(memo.assumptionSetName).toBe("No assumption set on file");
  });
});
