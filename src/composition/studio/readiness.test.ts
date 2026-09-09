/**
 * Launch readiness and the gate report it reads.
 *
 * Two failures are guarded here, and both have bitten this codebase's lineage:
 *
 *  - reading `allPass` without branching on `evaluated` first, which renders an
 *    unassessed prospect as "blocked";
 *  - treating a `pending` quality check as good enough to launch, when pending is
 *    exactly the unsigned native review that the human gate exists to stop.
 */
import { describe, expect, it } from "vitest";
import {
  REFUSAL_REASONS,
  asId,
  isoDate,
  isoInstant,
  money,
  type AssetClearance,
  type ComplianceSignoff,
  type Course,
  type Edition,
  type GateReport,
  type Opportunity,
  type OpportunityStage,
  type Partner,
  type ProductionTier,
  type Provenance,
  type QualityCheckResult,
  type RightKind,
  type RightsDeclaration,
  type SourceAsset,
  type VoiceConsent,
} from "@/contracts";
import { TIER_REQUIRED_RIGHTS } from "@/contracts";
import {
  DECLARED_PAYBACK_MONTHS,
  PROSPECT_NOT_ASSESSED_NOTE,
  channelPort,
  evaluationDate,
  gateReportFor,
  studioReadiness,
  territoryOfLocale,
} from "./readiness";

const AT = isoInstant("2026-09-08T00:00:00.000Z");
const declared: Provenance = { kind: "declared", sourceAsOf: isoDate("2026-09-08") };
const TENANT = asId<"Tenant">("tnt_demo");
const EDITION_ID = asId<"Edition">("edn_test_v1");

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

const edition = (tier: ProductionTier, channel: Edition["channel"]): Edition => ({
  id: EDITION_ID,
  tenantId: TENANT,
  opportunityId: asId<"Opportunity">("opp_test"),
  tier,
  channel,
  sourceVersion: "2026.02",
  status: "in_production",
});

const opportunity = (stage: OpportunityStage): Opportunity => ({
  id: asId<"Opportunity">("opp_test"),
  tenantId: TENANT,
  courseId: course.id,
  locale: "pt-BR",
  stage,
  assumptionSetId: asId<"AssumptionSet">("asm_base"),
  title: "Test edition — Brazilian Portuguese",
  createdAt: isoInstant("2026-01-01T00:00:00.000Z"),
  ...(stage === "committed" ? { committedAt: isoInstant("2026-02-01T00:00:00.000Z") } : {}),
});

const grant = (right: RightKind): RightsDeclaration => ({
  id: asId<"RightsDeclaration">(`rgt_${right}`),
  tenantId: TENANT,
  editionId: EDITION_ID,
  right,
  territory: "BR",
  termFrom: isoDate("2026-01-01"),
  termTo: isoDate("2029-01-01"),
  exclusive: false,
  state: "granted",
  provenance: declared,
});

const consent: VoiceConsent = {
  id: asId<"VoiceConsent">("vc_test"),
  tenantId: TENANT,
  editionId: EDITION_ID,
  subjectName: "Marisol Quintanar",
  state: "granted",
  scopeNote: "Synthetic voice for the pt-BR edition only.",
  provenance: declared,
};

const partner: Partner = {
  id: asId<"Partner">("prt_test"),
  tenantId: TENANT,
  name: "Bandeirante Cursos",
  locale: "pt-BR",
  roles: ["co_producer"],
  contactable: true,
  declaredAudience: 1_000,
  categoryCredibility: ["negotiation"],
  paymentRails: ["pix"],
  evidence: [declared],
};

const sourceAsset: SourceAsset = {
  id: "ast_stock",
  courseId: course.id,
  kind: "stock_image",
  description: "Stock photography",
  sublicensable: "unknown",
};

const cleared: AssetClearance = {
  id: asId<"AssetClearance">("clr_stock"),
  tenantId: TENANT,
  editionId: EDITION_ID,
  sourceAssetId: "ast_stock",
  status: "cleared",
  provenance: declared,
};

const signoff: ComplianceSignoff = {
  id: asId<"ComplianceSignoff">("sgn_test"),
  tenantId: TENANT,
  editionId: EDITION_ID,
  reviewerName: "Beatriz Almeida",
  territory: "BR",
  signedAt: isoInstant("2026-06-20T17:00:00.000Z"),
};

function report(
  stage: OpportunityStage,
  tier: ProductionTier = "ai_dub",
  channel: Edition["channel"] = "hotmart_marketplace",
): GateReport {
  return gateReportFor({
    edition: edition(tier, channel),
    opportunity: opportunity(stage),
    course,
    rights: TIER_REQUIRED_RIGHTS[tier].map(grant),
    voiceConsents: [consent],
    sourceAssets: [sourceAsset],
    clearances: [cleared],
    partners: [partner],
    signoffs: [signoff],
    evaluatedAt: AT,
  });
}

const pass = (kind: QualityCheckResult["kind"]): QualityCheckResult => ({
  kind,
  status: "pass",
  detail: "ok",
  findings: [],
});

describe("territory derivation", () => {
  it("takes the region from the locale", () => {
    expect(territoryOfLocale("pt-BR")).toBe("BR");
    expect(territoryOfLocale("es-MX")).toBe("MX");
  });

  it("uses the locale itself when there is no region, rather than matching everything", () => {
    expect(territoryOfLocale("ja")).toBe("JA");
  });
});

describe("gates are commit-only", () => {
  it("returns evaluated:false for a prospect — neither a pass nor a block", () => {
    const r = report("prospect");
    expect(r.evaluated).toBe(false);
    expect(r.results).toHaveLength(0);
    expect(r.allPass).toBe(false);
    expect(r.blockedCount).toBe(0);
    expect(PROSPECT_NOT_ASSESSED_NOTE).toMatch(/neither a pass nor a block/);
  });

  it("evaluates all six gates for a committed opportunity", () => {
    const r = report("committed");
    expect(r.evaluated).toBe(true);
    expect(r.results).toHaveLength(6);
    expect(r.allPass).toBe(true);
  });

  it("cannot be assessed without a course, and says so rather than guessing", () => {
    const r = gateReportFor({
      edition: edition("ai_dub", "hotmart_marketplace"),
      opportunity: opportunity("committed"),
      course: undefined,
      rights: [],
      voiceConsents: [],
      sourceAssets: [],
      clearances: [],
      partners: [],
      signoffs: [],
      evaluatedAt: AT,
    });
    expect(r.evaluated).toBe(false);
  });
});

describe("the channel port", () => {
  it("resolves the effective rule, and returns undefined when none is on file", () => {
    const on = evaluationDate(AT);
    expect(channelPort({ channel: "udemy_subscriptions", on })?.acceptedTiers).toEqual([
      "localized_assets",
      "native_record",
    ]);
    expect(channelPort({ channel: "udemy_marketplace", on })).toBeUndefined();
  });

  it("blocks the channel gate when the channel rejects the tier", () => {
    const r = report("committed", "ai_dub", "udemy_subscriptions");
    const channel = r.results.find((g) => g.gate === "channel");
    expect(channel?.status).toBe("blocked");
    expect(channel?.reasonCode).toBe("CHANNEL_TIER_REJECTED");
    expect(r.allPass).toBe(false);
  });
});

describe("launch readiness", () => {
  it("refuses with GATE_BLOCKED and lists every blocker", () => {
    const r = studioReadiness({
      report: report("committed", "ai_dub", "udemy_subscriptions"),
      quality: [pass("clearance_completeness")],
      unmeasuredCount: 0,
      course,
    });
    expect(r.readiness.ready).toBe(false);
    expect(r.readiness.reasonCode).toBe("GATE_BLOCKED");
    expect(r.readiness.reason).toBe(REFUSAL_REASONS.GATE_BLOCKED);
    expect(r.readiness.blockers.join(" ")).toContain("CHANNEL_TIER_REJECTED");
  });

  it("refuses on a PENDING quality check: unsigned is unreviewed, not passing", () => {
    const r = studioReadiness({
      report: report("committed"),
      quality: [
        pass("clearance_completeness"),
        { kind: "native_reviewer_signoff", status: "pending", detail: "awaiting a named reviewer", findings: [] },
      ],
      unmeasuredCount: 0,
      course,
    });
    expect(r.readiness.ready).toBe(false);
    expect(r.readiness.blockers.join(" ")).toContain("native_reviewer_signoff");
  });

  it("refuses on a FAILED quality check", () => {
    const r = studioReadiness({
      report: report("committed"),
      quality: [{ kind: "timing_fit", status: "fail", measured: 1.22, threshold: 1.05, detail: "overrun", findings: [] }],
      unmeasuredCount: 0,
      course,
    });
    expect(r.readiness.ready).toBe(false);
    expect(r.readiness.blockers.join(" ")).toContain("timing_fit");
  });

  it("does not refuse on a WARN: the keyword scan has no authority to block", () => {
    const r = studioReadiness({
      report: report("committed"),
      quality: [
        pass("clearance_completeness"),
        { kind: "forbidden_claims_keyword", status: "warn", measured: 1, threshold: 0, detail: "one hit", findings: ["x"] },
      ],
      unmeasuredCount: 0,
      course,
    });
    expect(r.readiness.ready).toBe(true);
    expect(r.readiness.blockers).toEqual([]);
  });

  it("refuses an unassessed prospect without calling it blocked", () => {
    const r = studioReadiness({
      report: report("prospect"),
      quality: [pass("clearance_completeness")],
      unmeasuredCount: 0,
      course,
    });
    expect(r.notAssessed).toBe(true);
    expect(r.readiness.ready).toBe(false);
    expect(r.readiness.blockers[0]).toMatch(/have not been evaluated/);
  });

  it("carries the unmeasured count, so an excluded check is visibly unanswered", () => {
    const r = studioReadiness({
      report: report("committed"),
      quality: [pass("clearance_completeness")],
      unmeasuredCount: 2,
      course,
    });
    expect(r.readiness.ready).toBe(true);
    expect(r.unmeasuredCount).toBe(2);
  });
});

describe("the declared payback window", () => {
  it("is stated, not computed, and sits inside the slow and medium half-lives", () => {
    expect(DECLARED_PAYBACK_MONTHS).toBe(12);
    const slow = studioReadiness({
      report: report("committed"),
      quality: [],
      unmeasuredCount: 0,
      course,
    });
    expect(slow.shelfLifeMonths).toBe(60);
    expect(slow.paybackMonths).toBe(12);
  });

  it("blocks shelf life for a fast-decay source", () => {
    const r = gateReportFor({
      edition: edition("subtitles", "hotmart_marketplace"),
      opportunity: opportunity("committed"),
      course: { ...course, decayClass: "fast" },
      rights: TIER_REQUIRED_RIGHTS.subtitles.map(grant),
      voiceConsents: [],
      sourceAssets: [sourceAsset],
      clearances: [cleared],
      partners: [partner],
      signoffs: [signoff],
      evaluatedAt: AT,
    });
    const shelf = r.results.find((g) => g.gate === "shelf_life");
    expect(shelf?.status).toBe("blocked");
    expect(shelf?.reasonCode).toBe("SHELF_LIFE_SHORT");
  });
});
