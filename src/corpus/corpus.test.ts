import { describe, expect, it } from "vitest";
import { canonical, TIER_REQUIRED_RIGHTS } from "@/contracts";
import { zImportRow } from "@/contracts/schemas";
import {
  ASSET_CLEARANCES,
  ASSUMPTION_SETS,
  COURSES,
  DUPLICATE_ROWS,
  EDITIONS,
  MARKETS,
  OFFER_OWNERSHIP,
  OPPORTUNITIES,
  PARTNERS,
  COMPLIANCE_SIGNOFFS,
  PIPELINE_STAGE_ROWS,
  REVIEWERS,
  RIGHTS_DECLARATIONS,
  SALES_HISTORY,
  SOURCE_ASSETS,
  VOICE_CONSENTS,
  clearancesForEdition,
  contactablePartnersInLocale,
  corpusStats,
  declarationsForEdition,
  hasComplianceSignoff,
  nativeReviewCompleted,
  operatorReceipt,
  validateCorpus,
  voiceConsentForEdition,
} from "./index";
import { TERRITORY_BY_EDITION } from "./rights";

const ids = (xs: readonly { id: string }[]): string[] => xs.map((x) => x.id);
/** Ids are branded, so a literal is never directly comparable. Look up by string. */
const find = <T extends { readonly id: string }>(xs: readonly T[], id: string): T | undefined =>
  xs.find((x) => x.id === id);
const dupes = (xs: readonly string[]): string[] => {
  const seen = new Set<string>();
  const out = new Set<string>();
  for (const x of xs) (seen.has(x) ? out : seen).add(x);
  return [...out];
};

describe("corpus validation", () => {
  it("parses every record through the contract schemas", () => {
    expect(() => validateCorpus()).not.toThrow();
  });

  it("never claims to have observed anything", () => {
    const provenances = [
      ...COURSES.map((c) => c.provenance),
      ...MARKETS.map((m) => m.provenance),
      ...PARTNERS.flatMap((p) => p.evidence),
      ...RIGHTS_DECLARATIONS.map((r) => r.provenance),
      ...ASSET_CLEARANCES.map((c) => c.provenance),
      ...VOICE_CONSENTS.map((v) => v.provenance),
      ...ASSUMPTION_SETS.flatMap((s) => s.inputs.map((i) => i.provenance)),
    ];
    expect(provenances.length).toBeGreaterThan(100);
    for (const p of provenances) expect(p.kind).not.toBe("observed");
  });
});

describe("identity", () => {
  it("has unique ids in every collection", () => {
    expect(dupes(ids(COURSES))).toEqual([]);
    expect(dupes(ids(SOURCE_ASSETS))).toEqual([]);
    expect(dupes(MARKETS.map((m) => m.locale))).toEqual([]);
    expect(dupes(ids(PARTNERS))).toEqual([]);
    expect(dupes(ids(REVIEWERS))).toEqual([]);
    expect(dupes(ids(OPPORTUNITIES))).toEqual([]);
    expect(dupes(ids(EDITIONS))).toEqual([]);
    expect(dupes(ids(PIPELINE_STAGE_ROWS))).toEqual([]);
    expect(dupes(ids(RIGHTS_DECLARATIONS))).toEqual([]);
    expect(dupes(ids(ASSET_CLEARANCES))).toEqual([]);
    expect(dupes(ids(VOICE_CONSENTS))).toEqual([]);
    expect(dupes(ids(COMPLIANCE_SIGNOFFS))).toEqual([]);
    expect(dupes(ids(ASSUMPTION_SETS))).toEqual([]);
    expect(dupes(OFFER_OWNERSHIP.map((o) => o.editionId))).toEqual([]);
  });

  it("has the shape the brief asked for", () => {
    const stats = corpusStats();
    expect(stats.courses).toBe(24);
    expect(stats.sourceAssets).toBeGreaterThanOrEqual(40);
    expect(stats.markets).toBe(10);
    expect(stats.partners).toBe(14);
    expect(stats.reviewers).toBe(8);
    expect(stats.opportunities).toBe(18);
    expect(stats.assumptionSets).toBe(3);
    expect(stats.opportunitiesByStage["archived"]).toBe(1);
    expect(stats.opportunitiesByStage["prospect"]).toBeGreaterThan(0);
    expect(stats.opportunitiesByStage["committed"]).toBeGreaterThan(0);
  });
});

describe("referential integrity", () => {
  const courseIds = new Set<string>(ids(COURSES));
  const assetIds = new Set<string>(ids(SOURCE_ASSETS));
  const locales = new Set<string>(MARKETS.map((m) => m.locale));
  const opportunityIds = new Set<string>(ids(OPPORTUNITIES));
  const editionIds = new Set<string>(ids(EDITIONS));
  const assumptionSetIds = new Set<string>(ids(ASSUMPTION_SETS));

  it("resolves opportunity -> course and opportunity -> market", () => {
    for (const o of OPPORTUNITIES) {
      expect(courseIds.has(o.courseId), `course for ${o.id}`).toBe(true);
      expect(locales.has(o.locale), `locale for ${o.id}`).toBe(true);
      expect(assumptionSetIds.has(o.assumptionSetId), `assumption set for ${o.id}`).toBe(true);
    }
  });

  it("resolves edition -> opportunity", () => {
    for (const e of EDITIONS) {
      expect(opportunityIds.has(e.opportunityId), `opportunity for ${e.id}`).toBe(true);
    }
  });

  it("resolves asset -> course and clearance -> asset and clearance -> edition", () => {
    for (const a of SOURCE_ASSETS) expect(courseIds.has(a.courseId), `course for ${a.id}`).toBe(true);
    for (const c of ASSET_CLEARANCES) {
      expect(assetIds.has(c.sourceAssetId), `asset for ${c.id}`).toBe(true);
      expect(editionIds.has(c.editionId), `edition for ${c.id}`).toBe(true);
    }
  });

  it("keeps every clearance against an asset that belongs to that edition's course", () => {
    for (const c of ASSET_CLEARANCES) {
      const edition = find(EDITIONS, c.editionId);
      const opp = OPPORTUNITIES.find((o) => o.id === (edition?.opportunityId ?? ""));
      const asset = find(SOURCE_ASSETS, c.sourceAssetId);
      expect(asset?.courseId).toBe(opp?.courseId);
    }
  });

  it("resolves rights, voice consent, pipeline stages and ownership to editions", () => {
    for (const r of RIGHTS_DECLARATIONS) expect(editionIds.has(r.editionId)).toBe(true);
    for (const v of VOICE_CONSENTS) expect(editionIds.has(v.editionId)).toBe(true);
    for (const s of PIPELINE_STAGE_ROWS) expect(editionIds.has(s.editionId)).toBe(true);
    for (const s of COMPLIANCE_SIGNOFFS) expect(editionIds.has(s.editionId)).toBe(true);
    for (const o of OFFER_OWNERSHIP) expect(editionIds.has(o.editionId)).toBe(true);
  });

  it("places every partner and reviewer in a locale the corpus actually models", () => {
    for (const p of PARTNERS) expect(locales.has(p.locale), `locale for ${p.id}`).toBe(true);
    for (const r of REVIEWERS) expect(locales.has(r.locale), `locale for ${r.id}`).toBe(true);
  });

  it("points every sales row at a launched edition", () => {
    const launched = new Set<string>(
      EDITIONS.filter((e) => e.status === "launched").map((e) => e.id),
    );
    expect(launched.size).toBeGreaterThanOrEqual(2);
    for (const row of SALES_HISTORY) expect(launched.has(row.editionId)).toBe(true);
  });
});

describe("compliance sign-offs are recorded exactly once", () => {
  /**
   * The anti-drift invariant. A sign-off used to be readable two ways — a
   * `ComplianceSignoff` row and a `native_review` stage marked `done` — and the
   * compliance gate could only see one of them. `ComplianceSignoff` is now the
   * record; the board is progress. This test makes them unable to disagree.
   */
  it("has a sign-off row exactly when native review completed under a named owner", () => {
    for (const e of EDITIONS) {
      expect(hasComplianceSignoff(e.id), `sign-off for ${e.id}`).toBe(
        nativeReviewCompleted(e.id),
      );
    }
  });

  it("names a reviewer and a territory on every sign-off", () => {
    expect(COMPLIANCE_SIGNOFFS.length).toBeGreaterThanOrEqual(3);
    for (const s of COMPLIANCE_SIGNOFFS) {
      expect(s.reviewerName.trim(), s.id).not.toBe("");
      expect(s.territory.length).toBeGreaterThanOrEqual(2);
      /* Territory must match the edition's rights territory, or a sign-off
         would clear claims for a country the licence never covered. */
      expect(s.territory).toBe(TERRITORY_BY_EDITION[s.editionId]);
    }
  });

  it("resolves every declared reviewerId to a reviewer row", () => {
    const reviewerIds = new Set<string>(ids(REVIEWERS));
    for (const s of COMPLIANCE_SIGNOFFS) {
      if (s.reviewerId === undefined) continue;
      expect(reviewerIds.has(s.reviewerId), `reviewer for ${s.id}`).toBe(true);
    }
  });

  it("leaves the regulated hi-IN edition unsigned, so the compliance gate has work", () => {
    expect(hasComplianceSignoff("edn_personal_finance_hi_in_v1")).toBe(false);
  });
});

describe("the gates have something real to catch", () => {
  it("leaves at least one modelled locale with no contactable partner", () => {
    const stranded = corpusStats().localesWithoutContactablePartner;
    expect(stranded.length).toBeGreaterThanOrEqual(1);
    expect(stranded).toContain("ja-JP");
    expect(contactablePartnersInLocale("ja-JP")).toHaveLength(0);
    /* ar-EG has a partner row, but it is not contactable — which is not the
       same thing as having a partner. */
    expect(PARTNERS.filter((p) => p.locale === "ar-EG").length).toBe(1);
    expect(contactablePartnersInLocale("ar-EG")).toHaveLength(0);
  });

  it("includes courses with a non-sublicensable third-party asset", () => {
    const blocked = SOURCE_ASSETS.filter((a) => a.sublicensable === "no");
    expect(blocked.length).toBeGreaterThanOrEqual(1);
    expect(new Set(blocked.map((a) => a.courseId)).size).toBeGreaterThanOrEqual(2);
    expect(SOURCE_ASSETS.some((a) => a.sublicensable === "unknown")).toBe(true);
  });

  it("has an edition with a clearance decision that was never taken", () => {
    const missing = ASSET_CLEARANCES.filter((c) => c.status === "missing");
    expect(missing.length).toBeGreaterThanOrEqual(1);
    expect(missing.map((c) => c.editionId)).toContain("edn_paid_ads_id_id_v1");
  });

  it("has an ai_dub edition whose synthetic-voice right is not granted", () => {
    const consent = voiceConsentForEdition("edn_sql_analytics_es_mx_v1");
    expect(consent?.state).toBe("requested");
    const voiceRight = declarationsForEdition("edn_sql_analytics_es_mx_v1").find(
      (d) => d.right === "synthetic_voice",
    );
    expect(voiceRight?.state).toBe("requested");
  });

  it("has an ai_dub edition pointed at the Udemy Subscriptions Program", () => {
    const edition = find(EDITIONS, "edn_pm_fundamentals_tr_tr_v1");
    expect(edition?.tier).toBe("ai_dub");
    expect(edition?.channel).toBe("udemy_subscriptions");
    const rejected = canonical.CANONICAL_CHANNEL_MATRIX.find(
      (r) => r.channel === "udemy_subscriptions" && r.tier === "ai_dub",
    );
    expect(rejected?.eligible).toBe(false);
  });

  it("has a regulated-claims edition with no signed native reviewer", () => {
    const opp = find(OPPORTUNITIES, "opp_personal_finance_hi_in");
    const course = find(COURSES, opp?.courseId ?? "");
    expect(course?.regulatedClaims).toBe(true);
    expect(hasComplianceSignoff("edn_personal_finance_hi_in_v1")).toBe(false);
    /* And no hi-IN reviewer claims regulated-claims credibility. */
    const hiReviewers = REVIEWERS.filter((r) => r.locale === "hi-IN");
    expect(hiReviewers.length).toBeGreaterThan(0);
    for (const r of hiReviewers) expect(r.specialisms).not.toContain("regulated claims");
  });

  it("has a fast-decay edition for the shelf-life gate", () => {
    const opp = find(OPPORTUNITIES, "opp_gridpilot_de_de");
    const course = find(COURSES, opp?.courseId ?? "");
    expect(course?.decayClass).toBe("fast");
  });
});

describe("the canonical lifecycle fixture", () => {
  it("exists in the corpus with the shape the fixture assumes", () => {
    const course = find(COURSES, canonical.CANONICAL_COURSE_ID);
    expect(course).toBeDefined();
    expect(course?.decayClass).toBe("slow");
    expect(course?.regulatedClaims).toBe(false);
    expect(course?.reviewCount ?? 0).toBeGreaterThan(20_000);

    const opp = find(OPPORTUNITIES, canonical.CANONICAL_OPPORTUNITY_ID);
    expect(opp?.stage).toBe("committed");
    expect(opp?.locale).toBe("pt-BR");
    expect(String(opp?.courseId)).toBe(canonical.CANONICAL_COURSE_ID);

    const edition = find(EDITIONS, canonical.CANONICAL_EDITION_ID);
    expect(String(edition?.opportunityId)).toBe(canonical.CANONICAL_OPPORTUNITY_ID);
    expect(edition?.tier).toBe("ai_dub");
    expect(edition?.channel).toBe("hotmart_marketplace");
    expect(edition?.status).toBe("launched");
  });

  it("can pass all six gates", () => {
    const editionId = canonical.CANONICAL_EDITION_ID;

    /* rights */
    const declarations = declarationsForEdition(editionId);
    for (const right of TIER_REQUIRED_RIGHTS.ai_dub) {
      const d = declarations.find((x) => x.right === right);
      expect(d?.state, `right ${right}`).toBe("granted");
    }
    expect(voiceConsentForEdition(editionId)?.state).toBe("granted");

    /* clearance */
    const clearances = clearancesForEdition(editionId);
    expect(clearances.length).toBeGreaterThan(0);
    for (const c of clearances) {
      expect(c.status).not.toBe("missing");
      if (c.status === "replace") expect(c.replacementPlan).toBeTruthy();
    }

    /* channel */
    const eligible = canonical.CANONICAL_CHANNEL_MATRIX.find(
      (r) => r.channel === "hotmart_marketplace" && r.tier === "ai_dub",
    );
    expect(eligible?.eligible).toBe(true);

    /* compliance: not a regulated category, and signed off anyway */
    expect(hasComplianceSignoff(editionId)).toBe(true);

    /* partner */
    expect(contactablePartnersInLocale("pt-BR").length).toBeGreaterThan(0);

    /* shelf life */
    expect(find(COURSES, canonical.CANONICAL_COURSE_ID)?.decayClass).toBe("slow");

    expect(canonical.CANONICAL_GATE_EXPECTATIONS).toEqual({
      rights: "pass",
      clearance: "pass",
      channel: "pass",
      compliance: "pass",
      partner: "pass",
      shelf_life: "pass",
    });
  });
});

describe("simulated sales history", () => {
  it("parses every row through zImportRow", () => {
    expect(SALES_HISTORY.length).toBeGreaterThan(120);
    for (const row of SALES_HISTORY) {
      const parsed = zImportRow.safeParse(row);
      expect(parsed.success, JSON.stringify(row)).toBe(true);
    }
  });

  it("spans roughly fourteen months", () => {
    const months = new Set(SALES_HISTORY.map((r) => r.occurredAt.slice(0, 7)));
    expect(months.size).toBeGreaterThanOrEqual(14);
  });

  it("contains every event type the ledger has to handle", () => {
    const kinds = new Set(SALES_HISTORY.map((r) => r.eventType));
    expect(kinds).toContain("sale");
    expect(kinds).toContain("refund");
    expect(kinds).toContain("reserve_hold");
    expect(kinds).toContain("reserve_release");
  });

  it("reverses refunds and chargebacks against a sale that exists", () => {
    const byId = new Map(SALES_HISTORY.map((r) => [r.transactionId, r]));
    for (const r of SALES_HISTORY) {
      if (r.eventType !== "refund" && r.eventType !== "chargeback") continue;
      const original = byId.get(r.reversesTransactionId ?? "");
      expect(original, `reversal ${r.transactionId}`).toBeDefined();
      expect(BigInt(r.operatorReceiptMinor)).toBe(-BigInt(original?.operatorReceiptMinor ?? "0"));
    }
  });

  it("agrees with the canonical settlement arithmetic", () => {
    expect(
      operatorReceipt(canonical.CANONICAL_GROSS_MINOR, true, "2026-10-01T12:00:00.000Z"),
    ).toBe(canonical.CANONICAL_OPERATOR_RECEIPT_MINOR);
    for (const row of SALES_HISTORY) {
      if (row.eventType !== "sale") continue;
      if (row.platformAccount === "acct_direct_owned") continue;
      const expected = operatorReceipt(
        BigInt(row.grossMinor),
        row.affiliatePartyId !== undefined,
        row.occurredAt,
      );
      expect(BigInt(row.operatorReceiptMinor), row.transactionId).toBe(expected);
    }
  });

  it("carries an unvalidated case whose dimensions no rule covers", () => {
    const odd = SALES_HISTORY.filter((r) => r.paymentMethod === "crypto_stablecoin");
    expect(odd.length).toBeGreaterThanOrEqual(1);
    for (const r of odd) expect(r.platformAccount).toBe("acct_direct_owned");
  });

  it("carries a byte-identical duplicate set for idempotency", () => {
    expect(DUPLICATE_ROWS.length).toBeGreaterThanOrEqual(3);
    for (const dup of DUPLICATE_ROWS) {
      const original = SALES_HISTORY.find(
        (r) =>
          r.platformAccount === dup.platformAccount &&
          r.transactionId === dup.transactionId &&
          r.transactionVersion === dup.transactionVersion &&
          r.eventType === dup.eventType &&
          r.currency === dup.currency,
      );
      expect(original).toEqual(dup);
    }
  });
});

describe("assumption sets", () => {
  it("uses genuinely different evidence grades across inputs", () => {
    const grades = new Set(ASSUMPTION_SETS.flatMap((s) => s.inputs.map((i) => i.grade)));
    expect(grades.size).toBeGreaterThanOrEqual(4);
  });

  it("covers every input the forecast needs, in all three sets", () => {
    const required = [
      "local_conversion_rate",
      "price_achieved",
      "refund_rate",
      "chargeback_rate",
      "installment_failure_rate",
      "cac",
      "rights_close_probability",
      "schedule_slip_days",
    ];
    for (const set of ASSUMPTION_SETS) {
      const present = set.inputs.map((i) => i.id);
      for (const id of required) expect(present, set.name).toContain(id);
    }
  });

  it("models schedule slip as 0/30/60/90 days", () => {
    for (const set of ASSUMPTION_SETS) {
      const slip = set.inputs.find((i) => i.id === "schedule_slip_days");
      expect(slip?.kind).toBe("categorical");
      if (slip?.kind === "categorical") {
        expect(slip.options.map((o) => o.value)).toEqual([0, 30, 60, 90]);
      }
    }
  });
});
