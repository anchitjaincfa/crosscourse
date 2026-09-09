/**
 * READ-ONLY DEMO MODE.
 *
 * The contract's words: "a write is REFUSED with a visible reason — it is never
 * silently accepted and dropped." So this asserts two things about EVERY write
 * method: the outcome is `{ ok: false, refusedBecause: "READ_ONLY_DEMO" }`, and
 * nothing throws. A thrown error would surface as a 500, which teaches an
 * operator nothing about why their button did not work.
 *
 * It also asserts the refusal comes BEFORE the capability check, so an operator
 * without a database gets "no database", not "you are not allowed".
 */
import { describe, expect, it } from "vitest";
import type { AuthContext, Edition, ForecastSnapshot, PipelineStage } from "@/contracts";
import { REFUSAL_REASONS, asId, isoDate, isoInstant, money } from "@/contracts";
import { DEMO_IDENTITIES, toAuthContext } from "../auth/identities";
import { FIXTURE_CORPUS, FIXTURE_IDS } from "../corpus-fixture";
import { createReadOnlyRepositories } from "./readonly";

const operator: AuthContext = toAuthContext(DEMO_IDENTITIES[0]!);
const rightsHolder: AuthContext = toAuthContext(DEMO_IDENTITIES[1]!);

const repos = (ctx: AuthContext) => createReadOnlyRepositories(ctx, FIXTURE_CORPUS);

const snapshot: Omit<ForecastSnapshot, "tenantId"> = {
  id: asId<"ForecastSnapshot">("fcs_readonly"),
  opportunityId: FIXTURE_IDS.opportunityId,
  asOf: isoDate("2026-09-08"),
  horizonEnd: isoDate("2027-09-08"),
  seed: 20260908,
  draws: 10_000,
  engineVersion: "0.1.0",
  corpusVersion: "fixture-2026-09-08",
  ruleSnapshotId: asId<"RuleSnapshot">("rs_1"),
  inputCanonicalJson: "{}",
  ruleCanonicalJson: "{}",
  sha256: "a".repeat(64),
  frozenAt: isoInstant("2026-09-08T00:00:00.000Z"),
  result: {
    stage: "committed",
    draws: 10_000,
    seed: 20260908,
    contributionP10: money(-100),
    contributionP50: money(500),
    contributionP90: money(2_000),
    contributionExpected: money(600),
    lossProbabilityPpm: 210_000,
    peakWorkingCapitalP90: money(-4_000),
    monthly: [],
    sensitivity: [],
    widestInputGrade: "C",
    inputGrades: {},
  },
};

const edition: Omit<Edition, "tenantId"> = {
  id: asId<"Edition">("edn_ro"),
  opportunityId: FIXTURE_IDS.opportunityId,
  tier: "subtitles",
  channel: "direct",
  sourceVersion: "2026.08",
  status: "planned",
};

const stage: PipelineStage = {
  id: "stg_ro",
  tenantId: FIXTURE_IDS.tenantId,
  editionId: FIXTURE_IDS.editionId,
  kind: "voice",
  status: "not_started",
  studioHours: 0,
  cost: money(0),
  slaDays: 1,
};

const provenance = { kind: "declared", sourceAsOf: isoDate("2026-09-08") } as const;

const EVERY_WRITE: readonly {
  name: string;
  run: (ctx: AuthContext) => Promise<{ ok: boolean; refusedBecause?: string }>;
}[] = [
  {
    name: "opportunities.create",
    run: (c) => repos(c).opportunities.create(c, {
      courseId: asId<"Course">("crs_negotiation_essentials"),
      locale: "pt-BR",
      stage: "prospect",
      assumptionSetId: asId<"AssumptionSet">("asm_baseline"),
      title: "x",
    }),
  },
  { name: "opportunities.commit", run: (c) => repos(c).opportunities.commit(c, FIXTURE_IDS.opportunityId) },
  { name: "opportunities.archive", run: (c) => repos(c).opportunities.archive(c, FIXTURE_IDS.opportunityId, "x") },
  { name: "editions.upsert", run: (c) => repos(c).editions.upsert(c, edition) },
  { name: "editions.updateStage", run: (c) => repos(c).editions.updateStage(c, stage) },
  {
    name: "rights.upsertDeclaration",
    run: (c) => repos(c).rights.upsertDeclaration(c, {
      id: asId<"RightsDeclaration">("rgt_ro"),
      editionId: FIXTURE_IDS.editionId,
      right: "dub",
      territory: "BR",
      termFrom: isoDate("2026-09-01"),
      termTo: isoDate("2029-09-01"),
      exclusive: false,
      state: "requested",
      provenance,
    }),
  },
  {
    name: "rights.upsertClearance",
    run: (c) => repos(c).rights.upsertClearance(c, {
      id: asId<"AssetClearance">("clr_ro"),
      editionId: FIXTURE_IDS.editionId,
      sourceAssetId: "sas_stock_photos",
      status: "cleared",
      provenance,
    }),
  },
  {
    name: "rights.upsertVoiceConsent",
    run: (c) => repos(c).rights.upsertVoiceConsent(c, {
      id: asId<"VoiceConsent">("vcn_ro"),
      editionId: FIXTURE_IDS.editionId,
      subjectName: "Priya Raman",
      state: "requested",
      scopeNote: "pt-BR dub only",
      provenance,
    }),
  },
  { name: "forecasts.freeze", run: (c) => repos(c).forecasts.freeze(c, snapshot) },
  { name: "forecasts.recordVariance", run: (c) => repos(c).forecasts.recordVariance(c, "fcs_readonly", "launch_delayed", "x") },
  { name: "ledger.importEvents", run: (c) => repos(c).ledger.importEvents(c, [FIXTURE_IDS.saleEvent]) },
  { name: "ledger.setPayoutState", run: (c) => repos(c).ledger.setPayoutState(c, FIXTURE_IDS.sellerStatementId, "approved") },
  {
    name: "audit.record",
    run: (c) => repos(c).audit.record(c, { area: "money", action: "x", subjectId: "y", detail: "z" }),
  },
];

describe("read-only demo mode refuses every write, visibly", () => {
  it("writable is false", () => {
    expect(repos(operator).writable).toBe(false);
  });

  for (const call of EVERY_WRITE) {
    it(`${call.name} returns READ_ONLY_DEMO and does not throw`, async () => {
      for (const ctx of [operator, rightsHolder]) {
        const outcome = await call.run(ctx);
        expect(outcome.ok, `${call.name} as ${ctx.role}`).toBe(false);
        expect(outcome.refusedBecause, `${call.name} as ${ctx.role}`).toBe("READ_ONLY_DEMO");
      }
    });
  }

  it("the refusal carries a human explanation from the reason registry", () => {
    expect(REFUSAL_REASONS.READ_ONLY_DEMO).toContain("refused, not dropped");
  });

  it("reads still work, and are still audience-scoped", async () => {
    const operatorStatements = await repos(operator).ledger.listStatements(operator);
    expect(operatorStatements).toHaveLength(2);

    const ownStatements = await repos(rightsHolder).ledger.listStatements(rightsHolder);
    expect(ownStatements).toHaveLength(1);
    expect(ownStatements[0]?.partyId).toBe(rightsHolder.partyId);
  });

  it("an empty corpus renders an empty demo rather than throwing", async () => {
    const { EMPTY_CORPUS } = await import("../corpus-provider");
    const empty = createReadOnlyRepositories(operator, EMPTY_CORPUS);
    expect(await empty.catalog.listCourses(operator)).toEqual([]);
    expect(await empty.ledger.listStatements(operator)).toEqual([]);
  });
});
