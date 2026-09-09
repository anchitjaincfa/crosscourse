/**
 * Rights readiness tests.
 *
 * The interesting half is the SEAM test at the bottom: for every edition in the
 * corpus, the cell this surface points at must be the cell the gates engine
 * blocked on. Two modules that agree on types and disagree on values is the
 * failure mode this file exists to catch — a rights screen that highlights the
 * wrong row is worse than one that shows nothing.
 */
import { describe, expect, it } from "vitest";
import {
  PRODUCTION_TIERS,
  TIER_REQUIRED_RIGHTS,
  asId,
  isoDate,
  isoInstant,
  type AssetClearance,
  type Provenance,
  type RightKind,
  type RightsDeclaration,
  type RightsState,
  type SourceAsset,
  type VoiceConsent,
} from "@/contracts";
import {
  ASSET_CLEARANCES,
  COURSE_BY_ID,
  EDITIONS,
  MARKET_BY_LOCALE,
  OPPORTUNITY_BY_ID,
  RIGHTS_DECLARATIONS,
  TERRITORY_BY_EDITION,
  assetsForCourse,
  voiceConsentForEdition,
} from "@/corpus";
import { clearanceGate, rightsGate, type GateInput } from "@/engine/gates/evaluate";
import {
  EXPIRING_SOON_DAYS,
  buildRightsMatrix,
  daysBetween,
  expiredCells,
  expiringCells,
  resolveClearances,
  resolveVoiceConsent,
  rollUpReadiness,
  sourceDrift,
  termStatus,
  territoryCovers,
  territoryForLocale,
  tierNeedsSyntheticVoice,
} from "./readiness";

const TENANT = asId<"Tenant">("tnt_demo");
const EDITION = asId<"Edition">("edn_test_v1");
const PROV: Provenance = { kind: "declared", sourceAsOf: isoDate("2026-09-08") };

function decl(
  right: RightKind,
  state: RightsState,
  from: string,
  to: string,
  territory = "BR",
  exclusive = false,
): RightsDeclaration {
  return {
    id: asId<"RightsDeclaration">(`rgt_${right}_${state}_${from}_${territory}`),
    tenantId: TENANT,
    editionId: EDITION,
    right,
    territory,
    termFrom: isoDate(from),
    termTo: isoDate(to),
    exclusive,
    state,
    provenance: PROV,
  };
}

const asset = (id: string, sublicensable: SourceAsset["sublicensable"]): SourceAsset => ({
  id,
  courseId: asId<"Course">("crs_test"),
  kind: "stock_image",
  description: `asset ${id}`,
  sublicensable,
});

function clearance(
  sourceAssetId: string,
  status: AssetClearance["status"],
  replacementPlan?: string,
): AssetClearance {
  return {
    id: asId<"AssetClearance">(`clr_${sourceAssetId}`),
    tenantId: TENANT,
    editionId: EDITION,
    sourceAssetId,
    status,
    ...(replacementPlan === undefined ? {} : { replacementPlan }),
    provenance: PROV,
  };
}

const consent = (state: VoiceConsent["state"]): VoiceConsent => ({
  id: asId<"VoiceConsent">("vcs_test"),
  tenantId: TENANT,
  editionId: EDITION,
  subjectName: "Test Instructor",
  state,
  scopeNote: "test",
  provenance: PROV,
});

/* ------------------------------------------- required rights by tier */

describe("required rights derive from the production tier", () => {
  it("takes the required set from TIER_REQUIRED_RIGHTS, never a local list", () => {
    for (const tier of PRODUCTION_TIERS) {
      const rows = buildRightsMatrix({
        tier,
        territory: "BR",
        on: "2026-09-08",
        declarations: [],
      });
      const required = rows.filter((r) => r.required).map((r) => r.right);
      expect([...required].sort()).toEqual([...TIER_REQUIRED_RIGHTS[tier]].sort());
    }
  });

  it("requires synthetic voice for an AI dub and not for a native re-record", () => {
    expect(tierNeedsSyntheticVoice("ai_dub")).toBe(true);
    expect(tierNeedsSyntheticVoice("localized_assets")).toBe(true);
    expect(tierNeedsSyntheticVoice("native_record")).toBe(false);
    expect(tierNeedsSyntheticVoice("subtitles")).toBe(false);
  });

  it("blocks a native re-record on likeness, which an AI dub does not require", () => {
    expect(TIER_REQUIRED_RIGHTS.native_record).toContain("likeness");
    const rows = buildRightsMatrix({
      tier: "native_record",
      territory: "BR",
      on: "2026-09-08",
      declarations: [decl("translate", "granted", "2026-01-01", "2027-01-01"), decl("adapt", "granted", "2026-01-01", "2027-01-01")],
    });
    const likeness = rows.find((r) => r.right === "likeness");
    expect(likeness?.blocking).toBe(true);
    expect(likeness?.resolvedState).toBe("not_requested");
  });

  it("still shows a declared right the tier does not require, unblocking", () => {
    const rows = buildRightsMatrix({
      tier: "subtitles",
      territory: "BR",
      on: "2026-09-08",
      declarations: [decl("marketing_excerpts", "expired", "2024-01-01", "2025-01-01")],
    });
    const extra = rows.find((r) => r.right === "marketing_excerpts");
    expect(extra).toBeDefined();
    expect(extra?.required).toBe(false);
    expect(extra?.blocking).toBe(false);
  });
});

/* ------------------------------------------------ expiry at a boundary */

describe("term expiry is decided by the calendar, not by the state field", () => {
  it("treats both ends of the term as inclusive", () => {
    expect(termStatus("2026-01-01", "2026-12-31", "2026-01-01")).toBe("active");
    // The last day of the term is inside the term, not outside it.
    expect(termStatus("2026-01-01", "2026-12-31", "2026-12-31")).toBe("expiring_soon");
    expect(termStatus("2026-01-01", "2026-12-31", "2027-01-01")).toBe("ended");
    expect(termStatus("2026-01-01", "2026-12-31", "2025-12-31")).toBe("not_yet_started");
  });

  it("reports a granted right whose term ended as EXPIRED, not granted", () => {
    const rows = buildRightsMatrix({
      tier: "subtitles",
      territory: "BR",
      on: "2027-01-01",
      declarations: [decl("translate", "granted", "2026-01-01", "2026-12-31")],
    });
    const translate = rows.find((r) => r.right === "translate");
    expect(translate?.resolvedState).toBe("expired");
    expect(translate?.blocking).toBe(true);
    expect(translate?.decidingCell?.declaredState).toBe("granted");
    expect(expiredCells(rows)).toHaveLength(1);
  });

  it("is still granted on the final day of the term", () => {
    const rows = buildRightsMatrix({
      tier: "subtitles",
      territory: "BR",
      on: "2026-12-31",
      declarations: [decl("translate", "granted", "2026-01-01", "2026-12-31")],
    });
    expect(rows.find((r) => r.right === "translate")?.resolvedState).toBe("granted");
    expect(expiredCells(rows)).toHaveLength(0);
  });

  it("flags a term ending inside the notice window as expiring soon", () => {
    const rows = buildRightsMatrix({
      tier: "subtitles",
      territory: "BR",
      on: "2026-10-01",
      declarations: [decl("translate", "granted", "2026-01-01", "2026-12-01")],
    });
    const soon = expiringCells(rows);
    expect(soon).toHaveLength(1);
    expect(soon[0]?.daysToTermEnd).toBe(61);
    expect(daysBetween("2026-10-01", "2026-12-01")).toBe(61);
    expect(soon[0]?.daysToTermEnd).toBeLessThanOrEqual(EXPIRING_SOON_DAYS);
  });

  it("ignores a declaration for a territory this edition does not need", () => {
    const rows = buildRightsMatrix({
      tier: "subtitles",
      territory: "BR",
      on: "2026-09-08",
      declarations: [decl("translate", "granted", "2026-01-01", "2027-01-01", "PT")],
    });
    const translate = rows.find((r) => r.right === "translate");
    expect(translate?.blocking).toBe(true);
    expect(translate?.cells).toHaveLength(1);
    expect(translate?.cells[0]?.inTerritory).toBe(false);
  });

  it("accepts a worldwide grant for any territory", () => {
    expect(territoryCovers("WW", "BR")).toBe(true);
    expect(territoryCovers("worldwide", "JP")).toBe(true);
    expect(territoryCovers("*", "ID")).toBe(true);
    expect(territoryCovers("ES", "MX")).toBe(false);
  });

  it("reports a refusal ahead of an expiry, and an expiry ahead of silence", () => {
    const rows = buildRightsMatrix({
      tier: "subtitles",
      territory: "BR",
      on: "2027-01-01",
      declarations: [
        decl("translate", "granted", "2026-01-01", "2026-12-31"),
        decl("translate", "refused", "2027-01-01", "2027-12-31"),
      ],
    });
    expect(rows.find((r) => r.right === "translate")?.resolvedState).toBe("refused");
  });
});

/* ------------------------------------------------- clearance resolution */

describe("clearance: a replacement without a plan is unresolved, not cleared", () => {
  const assets = [asset("a1", "yes"), asset("a2", "no"), asset("a3", "unknown"), asset("a4", "unknown")];

  it("separates cleared, planned, unresolved and undecided", () => {
    const rows = resolveClearances(assets, [
      clearance("a1", "cleared"),
      clearance("a2", "replace", "Swap for an in-house illustration set."),
      clearance("a3", "replace", "   "),
      clearance("a4", "missing"),
    ]);
    const byId = new Map(rows.map((r) => [r.asset.id, r]));
    expect(byId.get("a1")?.state).toBe("cleared");
    expect(byId.get("a1")?.blocking).toBe(false);
    expect(byId.get("a2")?.state).toBe("planned_replacement");
    expect(byId.get("a2")?.blocking).toBe(false);
    expect(byId.get("a3")?.state).toBe("unresolved");
    expect(byId.get("a3")?.blocking).toBe(true);
    expect(byId.get("a4")?.state).toBe("undecided");
    expect(byId.get("a4")?.blocking).toBe(true);
  });

  it("treats a missing row exactly like a `missing` status: no decision taken", () => {
    const rows = resolveClearances([asset("a9", "unknown")], []);
    expect(rows[0]?.state).toBe("undecided");
    expect(rows[0]?.blocking).toBe(true);
    expect(rows[0]?.clearance).toBeUndefined();
  });

  it("marks every non-`yes` asset as attention-worthy and sorts blockers first", () => {
    const rows = resolveClearances(assets, [
      clearance("a1", "cleared"),
      clearance("a2", "cleared"),
      clearance("a3", "cleared"),
      clearance("a4", "missing"),
    ]);
    expect(rows[0]?.asset.id).toBe("a4");
    expect(rows.filter((r) => r.attentionWorthy).map((r) => r.asset.id).sort()).toEqual([
      "a2",
      "a3",
      "a4",
    ]);
  });
});

/* ------------------------------------------------------------- rollup */

describe("readiness rollup", () => {
  const granted = (rights: readonly RightKind[]): readonly RightsDeclaration[] =>
    rights.map((r) => decl(r, "granted", "2026-01-01", "2028-01-01"));

  const rollup = (input: {
    tier: Parameters<typeof buildRightsMatrix>[0]["tier"];
    declarations: readonly RightsDeclaration[];
    assets?: readonly SourceAsset[];
    clearances?: readonly AssetClearance[];
    voice?: VoiceConsent | null;
    assessed?: boolean;
  }) => {
    const rows = buildRightsMatrix({
      tier: input.tier,
      territory: "BR",
      on: "2026-09-08",
      declarations: input.declarations,
    });
    return rollUpReadiness({
      assessed: input.assessed ?? true,
      rows,
      clearances: resolveClearances(input.assets ?? [], input.clearances ?? []),
      voice: resolveVoiceConsent(input.tier, input.voice ?? null),
    });
  };

  it("is ready when every required right is granted and consent is on file", () => {
    const r = rollup({
      tier: "ai_dub",
      declarations: granted(TIER_REQUIRED_RIGHTS.ai_dub),
      voice: consent("granted"),
    });
    expect(r.state).toBe("ready");
    expect(r.grantedCount).toBe(r.requiredCount);
    expect(r.blockingRights).toHaveLength(0);
  });

  it("blocks on voice consent even when every right is granted", () => {
    const r = rollup({
      tier: "ai_dub",
      declarations: granted(TIER_REQUIRED_RIGHTS.ai_dub),
      voice: consent("requested"),
    });
    expect(r.state).toBe("blocked");
    expect(r.voiceConsentBlocking).toBe(true);
    expect(r.blockingRights).toHaveLength(0);
  });

  it("does not require voice consent for a subtitle edition", () => {
    const r = rollup({ tier: "subtitles", declarations: granted(["translate"]), voice: null });
    expect(r.state).toBe("ready");
    expect(r.voiceConsentBlocking).toBe(false);
  });

  it("blocks on an undecided asset even when every right is granted", () => {
    const r = rollup({
      tier: "subtitles",
      declarations: granted(["translate"]),
      assets: [asset("a1", "unknown")],
      clearances: [],
    });
    expect(r.state).toBe("blocked");
    expect(r.blockingAssetIds).toEqual(["a1"]);
  });

  it("reports NOT ASSESSED for a prospect, never blocked", () => {
    const r = rollup({ tier: "ai_dub", declarations: [], assessed: false });
    expect(r.state).toBe("not_assessed");
    // The underlying facts are still counted; only the verdict is withheld.
    expect(r.blockingRights.length).toBeGreaterThan(0);
  });
});

/* ------------------------------------------------------- source drift */

describe("source drift", () => {
  it("flags an edition whose recorded source version differs from the course's", () => {
    expect(sourceDrift("2024.03", "2024.07").drifted).toBe(true);
    expect(sourceDrift("2026.02", "2026.02").drifted).toBe(false);
  });
});

/* ------------------------------------------------------- corpus seam */

const ON = "2026-09-08";
const AT = isoInstant("2026-09-08T12:00:00.000Z");

interface CorpusCase {
  readonly editionId: string;
  readonly territory: string;
  readonly matrix: ReturnType<typeof buildRightsMatrix>;
  readonly readiness: ReturnType<typeof rollUpReadiness>;
  readonly rightsResult: ReturnType<typeof rightsGate>;
  readonly clearanceResult: ReturnType<typeof clearanceGate>;
  readonly stage: string;
}

function corpusCase(editionId: string): CorpusCase {
  const edition = EDITIONS.find((e) => e.id === editionId);
  if (edition === undefined) throw new Error(`unknown edition ${editionId}`);
  const opportunity = OPPORTUNITY_BY_ID.get(edition.opportunityId);
  if (opportunity === undefined) throw new Error(`unknown opportunity for ${editionId}`);
  const course = COURSE_BY_ID.get(opportunity.courseId);
  if (course === undefined) throw new Error(`unknown course for ${editionId}`);

  const territory = territoryForLocale(opportunity.locale, MARKET_BY_LOCALE.get(opportunity.locale));
  const declarations = RIGHTS_DECLARATIONS.filter((d) => d.editionId === editionId);
  const clearances = ASSET_CLEARANCES.filter((c) => c.editionId === editionId);
  const assets = assetsForCourse(opportunity.courseId);
  const voiceConsent = voiceConsentForEdition(editionId);

  const matrix = buildRightsMatrix({ tier: edition.tier, territory, on: ON, declarations });
  const clearanceRows = resolveClearances(assets, clearances);
  const voice = resolveVoiceConsent(edition.tier, voiceConsent);
  const readiness = rollUpReadiness({
    assessed: opportunity.stage === "committed",
    rows: matrix,
    clearances: clearanceRows,
    voice,
  });

  const input: GateInput = {
    stage: opportunity.stage,
    edition: { id: edition.id, tier: edition.tier, channel: edition.channel },
    course: { id: course.id, decayClass: course.decayClass, regulatedClaims: course.regulatedClaims },
    territory,
    locale: opportunity.locale,
    evaluatedAt: AT,
    rights: declarations,
    voiceConsents: voiceConsent ? [voiceConsent] : [],
    sourceAssets: assets,
    clearances,
    partners: [],
    signoffs: [],
    requiredPaybackMonths: 0,
    channelPort: () => undefined,
  };

  return {
    editionId,
    territory,
    matrix,
    readiness,
    rightsResult: rightsGate(input),
    clearanceResult: clearanceGate(input),
    stage: opportunity.stage,
  };
}

describe("corpus: the highlighted cell is the cell the gate blocked on", () => {
  const cases = EDITIONS.map((e) => corpusCase(String(e.id)));

  it("derives the same territory the corpus mapped for every edition", () => {
    for (const c of cases) {
      expect(c.territory).toBe(TERRITORY_BY_EDITION[c.editionId]);
    }
  });

  it("agrees with the rights and clearance gates on every committed edition", () => {
    for (const c of cases.filter((x) => x.stage === "committed")) {
      const engineBlocked =
        c.rightsResult.status === "blocked" || c.clearanceResult.status === "blocked";
      expect([c.editionId, c.readiness.state]).toEqual([
        c.editionId,
        engineBlocked ? "blocked" : "ready",
      ]);
    }
  });

  it("never calls a prospect blocked", () => {
    for (const c of cases.filter((x) => x.stage !== "committed")) {
      expect(c.readiness.state).toBe("not_assessed");
    }
  });

  it("has the canonical Brazilian edition fully ready", () => {
    const c = corpusCase("edn_negotiation_pt_br_v1");
    expect(c.territory).toBe("BR");
    expect(c.readiness.state).toBe("ready");
    expect(c.readiness.grantedCount).toBe(c.readiness.requiredCount);
    expect(c.readiness.expired).toBe(0);
    expect(c.rightsResult.reasonCode).toBe("RIGHTS_OK");
    expect(c.clearanceResult.reasonCode).toBe("CLEARANCE_OK");
  });

  it("points at the synthetic-voice licence cell for the es-MX edition", () => {
    const c = corpusCase("edn_sql_analytics_es_mx_v1");
    expect(c.readiness.state).toBe("blocked");

    // TWO things are unmet on this edition and the order matters. The gate
    // returns on the FIRST required right that is not granted, so the reason
    // code is RIGHTS_MISSING for the synthetic_voice DECLARATION — it never
    // reaches the consent check, which would have said RIGHTS_NO_VOICE_CONSENT.
    // The surface therefore has to show both: the licence cell is what the gate
    // blocked on, and the consent is a second requirement that is also unmet.
    expect(c.rightsResult.reasonCode).toBe("RIGHTS_MISSING");

    const cell = c.matrix.find((r) => r.right === "synthetic_voice");
    expect(cell?.required).toBe(true);
    expect(cell?.resolvedState).toBe("requested");
    expect(cell?.blocking).toBe(true);
    expect(c.readiness.blockingRights).toEqual(["synthetic_voice"]);
    expect(c.readiness.voiceConsentBlocking).toBe(true);
    expect(c.readiness.blockingAssetIds).toHaveLength(0);
  });

  it("points at the undecided asset for the id-ID edition, and at nothing else", () => {
    const c = corpusCase("edn_paid_ads_id_id_v1");
    expect(c.readiness.state).toBe("blocked");
    expect(c.readiness.blockingRights).toHaveLength(0);
    expect(c.readiness.voiceConsentBlocking).toBe(false);
    expect(c.readiness.blockingAssetIds).toEqual(["ast_ads_02"]);
    expect(c.clearanceResult.reasonCode).toBe("CLEARANCE_MISSING");
  });

  it("leaves rights and clearance clean on the editions blocked by other gates", () => {
    for (const id of [
      "edn_b2b_sales_es_es_v1",
      "edn_pm_fundamentals_tr_tr_v1",
      "edn_personal_finance_hi_in_v1",
      "edn_ux_research_ja_jp_v1",
      "edn_gridpilot_de_de_v1",
    ]) {
      const c = corpusCase(id);
      expect([id, c.readiness.state]).toEqual([id, "ready"]);
    }
  });

  it("surfaces the already-expired marketing grant on the ar-EG prospect", () => {
    const c = corpusCase("edn_portrait_lighting_ar_eg_v1");
    const row = c.matrix.find((r) => r.right === "marketing_excerpts");
    expect(row?.resolvedState).toBe("expired");
    expect(row?.required).toBe(false);
    expect(c.readiness.expired).toBe(1);
    // Still not assessed: it is a prospect.
    expect(c.readiness.state).toBe("not_assessed");
  });
});
