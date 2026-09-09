/**
 * THE SEAM TEST: the corpus wired into the gates engine.
 *
 * Both modules were green in isolation and still disagreed. `src/corpus`
 * recorded a named reviewer's sign-off as a `native_review` pipeline stage
 * marked `done`; `src/engine/gates` read a `signoffs` array of its own local
 * type. Nothing imported both, so nothing failed — and in production the
 * compliance gate would have seen zero sign-offs and blocked every
 * regulated-claims edition. One contract type (`ComplianceSignoff`) now carries
 * the fact, and this file is the test that actually crosses the seam.
 *
 * It lives in `tests/` because the module boundaries forbid `src/engine`
 * importing `src/corpus` (the engine is pure and depends only on contracts) and
 * forbid `src/corpus` importing `src/engine`. The composition of the two is a
 * property of the system, so it is tested at the system level.
 */
import { describe, expect, it } from "vitest";
import {
  DECAY_HALF_LIFE_MONTHS,
  GATE_KINDS,
  canonical,
  isoInstant,
  type Course,
  type Edition,
  type GateKind,
  type GateResult,
} from "@/contracts";
import {
  ASSET_CLEARANCES,
  COMPLIANCE_SIGNOFFS,
  COURSE_BY_ID,
  EDITIONS,
  OPPORTUNITY_BY_ID,
  PARTNERS,
  SOURCE_ASSETS,
  TERRITORY_BY_EDITION,
  VOICE_CONSENTS,
  declarationsForEdition,
} from "@/corpus";
import { DEFAULT_RULE_SNAPSHOT } from "@/engine/rules";
import {
  complianceGate,
  evaluateGates,
  type ChannelEligibilityPort,
  type GateInput,
} from "@/engine/gates/evaluate";

/** Evaluation date. Inside every rights term and every rule's effective window. */
const AT = isoInstant("2026-10-01T12:00:00.000Z");

/**
 * The port, resolved from the SHIPPING rule fixtures — not a stub. A channel
 * with no rule on file resolves to `undefined` and the gate fails closed, which
 * is the behaviour a commit decision needs.
 */
const channelPort: ChannelEligibilityPort = ({ channel, on }) =>
  DEFAULT_RULE_SNAPSHOT.channelEligibility.find(
    (r) => r.channel === channel && r.effectiveFrom <= on && (r.effectiveTo ?? "9999-12-31") >= on,
  );

/**
 * Payback months come from the FORECAST, not the corpus, so the caller supplies
 * them. Six months clears every decay class in this corpus except the
 * fast-decaying 2024 SaaS course, which is the point of that fixture.
 */
const PAYBACK_MONTHS: Readonly<Record<string, number>> = {
  edn_gridpilot_de_de_v1: DECAY_HALF_LIFE_MONTHS.fast + 3,
};
const DEFAULT_PAYBACK_MONTHS = 6;

function inputFor(edition: Edition, over: Partial<GateInput> = {}): GateInput {
  const opportunity = OPPORTUNITY_BY_ID.get(edition.opportunityId);
  if (opportunity === undefined) throw new Error(`no opportunity for ${edition.id}`);
  const course: Course | undefined = COURSE_BY_ID.get(opportunity.courseId);
  if (course === undefined) throw new Error(`no course for ${edition.id}`);
  const territory = TERRITORY_BY_EDITION[edition.id];
  if (territory === undefined) throw new Error(`no territory for ${edition.id}`);

  return {
    stage: opportunity.stage,
    edition: { id: edition.id, tier: edition.tier, channel: edition.channel },
    course: {
      id: course.id,
      decayClass: course.decayClass,
      regulatedClaims: course.regulatedClaims,
    },
    territory,
    locale: opportunity.locale,
    evaluatedAt: AT,
    rights: declarationsForEdition(edition.id),
    voiceConsents: VOICE_CONSENTS,
    sourceAssets: SOURCE_ASSETS,
    clearances: ASSET_CLEARANCES,
    partners: PARTNERS,
    signoffs: COMPLIANCE_SIGNOFFS,
    requiredPaybackMonths: PAYBACK_MONTHS[edition.id] ?? DEFAULT_PAYBACK_MONTHS,
    channelPort,
    ...over,
  };
}

const editionById = (id: string): Edition => {
  const e = EDITIONS.find((x) => x.id === id);
  if (e === undefined) throw new Error(`no edition ${id}`);
  return e;
};

const blocked = (results: readonly GateResult[]): GateKind[] =>
  results.filter((r) => r.status === "blocked").map((r) => r.gate);

describe("the canonical edition, evaluated from corpus data", () => {
  const report = evaluateGates(inputFor(editionById(canonical.CANONICAL_EDITION_ID)));

  it("was assessed at all", () => {
    expect(report.evaluated).toBe(true);
    expect(report.results).toHaveLength(GATE_KINDS.length);
  });

  it("passes all six gates", () => {
    expect(blocked(report.results)).toEqual([]);
    expect(report.allPass).toBe(true);
    expect(report.blockedCount).toBe(0);
    for (const r of report.results) {
      expect(r.status, `${r.gate}: ${r.reason}`).toBe(
        canonical.CANONICAL_GATE_EXPECTATIONS[r.gate],
      );
    }
  });

  /**
   * THE REGRESSION. The canonical course is not a regulated category, so the
   * compliance gate would pass it without ever looking at a sign-off — which is
   * exactly why the two-representation bug survived. Force the regulated flag on
   * and the gate has to find a real `ComplianceSignoff` row in the corpus.
   */
  it("passes compliance on a real corpus sign-off when claims ARE regulated", () => {
    const edition = editionById(canonical.CANONICAL_EDITION_ID);
    const base = inputFor(edition);
    const result = complianceGate({
      ...base,
      course: { ...base.course, regulatedClaims: true },
    });
    expect(result.status).toBe("pass");
    expect(result.reasonCode).toBe("COMPLIANCE_OK");
    expect(result.evidenceIds).toEqual([`sgn_${canonical.CANONICAL_EDITION_ID}`]);
  });

  it("blocks compliance when the corpus holds no sign-off for the edition", () => {
    const edition = editionById(canonical.CANONICAL_EDITION_ID);
    const base = inputFor(edition);
    const result = complianceGate({
      ...base,
      course: { ...base.course, regulatedClaims: true },
      signoffs: [],
    });
    expect(result.reasonCode).toBe("COMPLIANCE_UNSIGNED");
  });
});

/**
 * The corpus is built so each blocked edition blocks on EXACTLY ONE gate: a
 * second block would mask the first and the gate could not be tested alone.
 */
const EXPECTED_BLOCK: Readonly<Record<string, GateKind | null>> = {
  edn_negotiation_pt_br_v1: null,
  edn_b2b_sales_es_es_v1: null,
  edn_sql_analytics_es_mx_v1: "rights",
  edn_paid_ads_id_id_v1: "clearance",
  edn_pm_fundamentals_tr_tr_v1: "channel",
  edn_personal_finance_hi_in_v1: "compliance",
  edn_ux_research_ja_jp_v1: "partner",
  edn_gridpilot_de_de_v1: "shelf_life",
};

describe("every committed edition blocks on exactly the gate the corpus intends", () => {
  for (const [editionId, expected] of Object.entries(EXPECTED_BLOCK)) {
    it(`${editionId} -> ${expected ?? "no block"}`, () => {
      const report = evaluateGates(inputFor(editionById(editionId)));
      expect(report.evaluated).toBe(true);
      expect(blocked(report.results)).toEqual(expected === null ? [] : [expected]);
      expect(report.blockedCount).toBe(expected === null ? 0 : 1);
    });
  }

  it("covers all six gates across the corpus, so no gate is untested", () => {
    const covered = new Set(Object.values(EXPECTED_BLOCK).filter((g): g is GateKind => g !== null));
    expect([...covered].sort()).toEqual([...GATE_KINDS].sort());
  });

  it("blocks the regulated hi-IN edition on compliance and nothing else", () => {
    const report = evaluateGates(inputFor(editionById("edn_personal_finance_hi_in_v1")));
    const compliance = report.results.find((r) => r.gate === "compliance");
    expect(compliance?.status).toBe("blocked");
    expect(compliance?.reasonCode).toBe("COMPLIANCE_UNSIGNED");
    expect(compliance?.unblockingAction).toContain("IN");
    expect(blocked(report.results)).toEqual(["compliance"]);
  });
});

describe("prospects are never blocked, however bad their facts", () => {
  const prospects = EDITIONS.filter((e) => {
    const o = OPPORTUNITY_BY_ID.get(e.opportunityId);
    return o !== undefined && o.stage !== "committed";
  });

  it("has some to check", () => {
    expect(prospects.length).toBeGreaterThan(0);
  });

  for (const edition of prospects) {
    it(`${edition.id} is not assessed`, () => {
      const report = evaluateGates(inputFor(edition));
      expect(report.evaluated).toBe(false);
      expect(report.results).toEqual([]);
      expect(report.blockedCount).toBe(0);
    });
  }
});
