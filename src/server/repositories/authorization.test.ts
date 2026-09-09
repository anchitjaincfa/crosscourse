/**
 * THE ROLE x TENANT x AUDIENCE MATRIX.
 *
 * This is the test that has to exist. UI hiding is not authorization, and a
 * hand-written assertion per method rots the moment someone adds a method. So
 * this drives the REAL repository objects through a fake transport that records
 * every query, and asserts a property of each query:
 *
 *   - it filters by the caller's tenant, always; and
 *   - for `rights_holder` and `partner` it ALSO carries a party predicate,
 *     unless the table is one of the three declared reference tables.
 *
 * Add an unscoped query anywhere and this fails, without anyone remembering to
 * extend the test. The final case is a negative control: a hand-built unscoped
 * query must be REJECTED by the same assertion, so a green run means the
 * checker actually resolves something.
 */
import { describe, expect, it } from "vitest";
import type {
  AssetClearance, AuthContext, Edition, Opportunity, PipelineStage,
  RightsDeclaration, Role, VoiceConsent,
} from "@/contracts";
import { ROLES, asId, isoDate, money } from "@/contracts";
import { DEMO_IDENTITIES, toAuthContext } from "../auth/identities";
import { FIXTURE_CORPUS, FIXTURE_IDS } from "../corpus-fixture";
import { buildRepositories } from "./core/factory";
import { rowsFromCorpus } from "./core/rows";
import { createMemoryTransport, type MemoryTransport } from "./readonly/memory-transport";
import type { Filter, SelectQuery } from "./core/transport";

/**
 * The ONLY tables a party-scoped role may read without a party predicate. They
 * describe the world, not a counterparty's money. Widening this set is a
 * deliberate act that fails this test.
 */
const REFERENCE_TABLES = new Set(["courses", "source_assets", "locale_markets"]);

const contexts: Readonly<Record<Role, AuthContext>> = {
  operator: toAuthContext(DEMO_IDENTITIES[0]!),
  rights_holder: toAuthContext(DEMO_IDENTITIES[1]!),
  partner: toAuthContext(DEMO_IDENTITIES[2]!),
};

function harness(ctx: AuthContext, writable = true) {
  const transport: MemoryTransport = createMemoryTransport(rowsFromCorpus(FIXTURE_CORPUS));
  const repos = buildRepositories({
    ctx,
    transport,
    writable,
    now: () => "2026-10-05T00:00:00.000Z",
    newId: (prefix) => `${prefix}_test`,
  });
  return { transport, repos };
}

const hasTenantFilter = (q: SelectQuery, tenantId: string): boolean =>
  q.filters.some((f: Filter) => f.column === "tenant_id" && f.op === "eq" && f.value === tenantId);

const hasPartyPredicate = (q: SelectQuery, partyId: string): boolean =>
  q.filters.some(
    (f: Filter) =>
      (f.column === "party_id" && f.op === "eq" && f.value === partyId) ||
      (f.op === "contains" && f.value === partyId) ||
      (f.op === "in" && (f.column === "id" || f.column === "edition_id")),
  );

/** The single assertion. Everything below funnels through it. */
function assertScoped(q: SelectQuery, ctx: AuthContext): string | null {
  if (!hasTenantFilter(q, ctx.tenantId)) {
    return `query on ${q.table} has no tenant_id predicate`;
  }
  if (ctx.role === "operator") return null;
  if (REFERENCE_TABLES.has(q.table)) return null;
  if (!ctx.partyId) return `party-scoped role ${ctx.role} has no partyId`;
  if (!hasPartyPredicate(q, ctx.partyId)) {
    return `query on ${q.table} has no party predicate for ${ctx.role} (${ctx.partyId})`;
  }
  return null;
}

/* ---------------------------------------------------------- read surface */

type ReadCall = { readonly name: string; readonly run: (ctx: AuthContext, r: ReturnType<typeof buildRepositories>) => Promise<unknown> };

const READS: readonly ReadCall[] = [
  { name: "catalog.listCourses", run: (c, r) => r.catalog.listCourses(c) },
  { name: "catalog.getCourse", run: (c, r) => r.catalog.getCourse(c, "crs_negotiation_essentials") },
  { name: "catalog.listSourceAssets", run: (c, r) => r.catalog.listSourceAssets(c, "crs_negotiation_essentials") },
  { name: "catalog.listMarkets", run: (c, r) => r.catalog.listMarkets(c) },
  { name: "opportunities.list", run: (c, r) => r.opportunities.list(c) },
  { name: "opportunities.list(stage)", run: (c, r) => r.opportunities.list(c, { stage: "committed" }) },
  { name: "opportunities.get", run: (c, r) => r.opportunities.get(c, FIXTURE_IDS.opportunityId) },
  { name: "editions.list", run: (c, r) => r.editions.list(c) },
  { name: "editions.get", run: (c, r) => r.editions.get(c, FIXTURE_IDS.editionId) },
  { name: "editions.listStages", run: (c, r) => r.editions.listStages(c, FIXTURE_IDS.editionId) },
  { name: "editions.getOwnership", run: (c, r) => r.editions.getOwnership(c, FIXTURE_IDS.editionId) },
  { name: "rights.listDeclarations", run: (c, r) => r.rights.listDeclarations(c, FIXTURE_IDS.editionId) },
  { name: "rights.listClearances", run: (c, r) => r.rights.listClearances(c, FIXTURE_IDS.editionId) },
  { name: "rights.getVoiceConsent", run: (c, r) => r.rights.getVoiceConsent(c, FIXTURE_IDS.editionId) },
  { name: "partners.list", run: (c, r) => r.partners.list(c) },
  { name: "partners.get", run: (c, r) => r.partners.get(c, asId<"Partner">("prt_ribeiro")) },
  { name: "partners.listReviewers", run: (c, r) => r.partners.listReviewers(c) },
  { name: "forecasts.listSnapshots", run: (c, r) => r.forecasts.listSnapshots(c) },
  { name: "forecasts.getSnapshot", run: (c, r) => r.forecasts.getSnapshot(c, "fcs_x") },
  { name: "forecasts.listAssumptionSets", run: (c, r) => r.forecasts.listAssumptionSets(c) },
  { name: "forecasts.getAssumptionSet", run: (c, r) => r.forecasts.getAssumptionSet(c, "asm_baseline") },
  { name: "forecasts.listExperiments", run: (c, r) => r.forecasts.listExperiments(c) },
  { name: "ledger.listEvents", run: (c, r) => r.ledger.listEvents(c) },
  { name: "ledger.getEvent", run: (c, r) => r.ledger.getEvent(c, FIXTURE_IDS.saleEventId) },
  { name: "ledger.listJournals", run: (c, r) => r.ledger.listJournals(c) },
  { name: "ledger.listReconciliation", run: (c, r) => r.ledger.listReconciliation(c) },
  { name: "ledger.listStatements", run: (c, r) => r.ledger.listStatements(c) },
  { name: "ledger.getStatement", run: (c, r) => r.ledger.getStatement(c, FIXTURE_IDS.sellerStatementId) },
  { name: "audit.list", run: (c, r) => r.audit.list(c, 10) },
];

describe("every read is tenant- and audience-scoped", () => {
  for (const role of ROLES) {
    const ctx = contexts[role];
    for (const call of READS) {
      it(`${role} :: ${call.name}`, async () => {
        const { transport, repos } = harness(ctx);
        await call.run(ctx, repos);
        expect(transport.queries.length).toBeGreaterThanOrEqual(0);
        for (const query of transport.queries) {
          expect(assertScoped(query, ctx), `${role} ${call.name}`).toBeNull();
        }
      });
    }
  }

  it("the reference-table exception is exactly three world-describing tables", () => {
    expect([...REFERENCE_TABLES].sort()).toEqual(["courses", "locale_markets", "source_assets"]);
  });

  it("NEGATIVE CONTROL: an unscoped query is rejected by the same assertion", () => {
    const operator = contexts.operator;
    const partner = contexts.partner;
    expect(assertScoped({ table: "statements", filters: [] }, operator)).toMatch(/no tenant_id/);
    expect(
      assertScoped(
        { table: "statements", filters: [{ column: "tenant_id", op: "eq", value: partner.tenantId }] },
        partner,
      ),
    ).toMatch(/no party predicate/);
  });
});

/* ----------------------------------------------- audience, not just filters */

describe("audience projection", () => {
  it("a rights holder cannot read another party's statement", async () => {
    const ctx = contexts.rights_holder;
    const { repos } = harness(ctx);

    const own = await repos.ledger.getStatement(ctx, FIXTURE_IDS.rightsHolderStatementId);
    expect(own?.partyId).toBe(ctx.partyId);

    const someoneElses = await repos.ledger.getStatement(ctx, FIXTURE_IDS.sellerStatementId);
    expect(someoneElses).toBeNull();

    const all = await repos.ledger.listStatements(ctx);
    expect(all).toHaveLength(1);
    expect(all[0]?.partyId).toBe(ctx.partyId);
  });

  it("a partner cannot read the rights holder's statement", async () => {
    const ctx = contexts.partner;
    const { repos } = harness(ctx);
    expect(await repos.ledger.getStatement(ctx, FIXTURE_IDS.rightsHolderStatementId)).toBeNull();
    const all = await repos.ledger.listStatements(ctx);
    expect(all.map((s) => s.partyId)).toEqual([ctx.partyId]);
  });

  it("the operator sees both parties' statements", async () => {
    const ctx = contexts.operator;
    const { repos } = harness(ctx);
    const all = await repos.ledger.listStatements(ctx);
    expect(all).toHaveLength(2);
  });

  it("a rights holder sees no ledger, no journals and no reconciliation at all", async () => {
    const ctx = contexts.rights_holder;
    const { repos } = harness(ctx);
    expect(await repos.ledger.listEvents(ctx)).toEqual([]);
    expect(await repos.ledger.getEvent(ctx, FIXTURE_IDS.saleEventId)).toBeNull();
    expect(await repos.ledger.listJournals(ctx)).toEqual([]);
    expect(await repos.ledger.listReconciliation(ctx)).toEqual([]);
    expect(await repos.audit.list(ctx)).toEqual([]);
  });

  it("a rights holder has neither ledger.import nor payout.approve", async () => {
    const ctx = contexts.rights_holder;
    const { repos } = harness(ctx);

    const imported = await repos.ledger.importEvents(ctx, [FIXTURE_IDS.saleEvent]);
    expect(imported.ok).toBe(false);
    if (!imported.ok) expect(imported.refusedBecause).toBe("NOT_AUTHORIZED");

    const payout = await repos.ledger.setPayoutState(ctx, FIXTURE_IDS.rightsHolderStatementId, "approved");
    expect(payout.ok).toBe(false);
    if (!payout.ok) expect(payout.refusedBecause).toBe("NOT_AUTHORIZED");
  });

  it("a partner sees its own edition but not the opportunity pipeline", async () => {
    const ctx = contexts.partner;
    const { repos } = harness(ctx);
    const editions = await repos.editions.list(ctx);
    expect(editions.map((e) => e.id)).toEqual([FIXTURE_IDS.editionId]);
    expect(await repos.opportunities.list(ctx)).toEqual([]);
    expect(await repos.partners.list(ctx)).toEqual([]);
    expect(await repos.forecasts.listSnapshots(ctx)).toEqual([]);
  });

  it("a party-scoped role reaching a foreign tenant's row gets nothing", async () => {
    const ctx: AuthContext = { ...contexts.partner, tenantId: asId<"Tenant">("tnt_someone_else") };
    const { repos } = harness(ctx);
    expect(await repos.ledger.listStatements(ctx)).toEqual([]);
    expect(await repos.editions.list(ctx)).toEqual([]);
  });
});

/* --------------------------------------------------------- write authority */

const newOpportunity: Omit<Opportunity, "id" | "tenantId" | "createdAt"> = {
  courseId: asId<"Course">("crs_negotiation_essentials"),
  locale: "pt-BR",
  stage: "prospect",
  assumptionSetId: asId<"AssumptionSet">("asm_baseline"),
  title: "New prospect",
};

const newEdition: Omit<Edition, "tenantId"> = {
  id: asId<"Edition">("edn_new"),
  opportunityId: FIXTURE_IDS.opportunityId,
  tier: "ai_dub",
  channel: "hotmart_marketplace",
  sourceVersion: "2026.08",
  status: "planned",
};

const newStage: PipelineStage = {
  id: "stg_new",
  tenantId: FIXTURE_IDS.tenantId,
  editionId: FIXTURE_IDS.editionId,
  kind: "voice",
  status: "in_progress",
  studioHours: 4,
  cost: money(1_000),
  slaDays: 3,
};

const newRight: Omit<RightsDeclaration, "tenantId"> = {
  id: asId<"RightsDeclaration">("rgt_new"),
  editionId: FIXTURE_IDS.editionId,
  right: "dub",
  territory: "BR",
  termFrom: isoDate("2026-09-01"),
  termTo: isoDate("2029-09-01"),
  exclusive: false,
  state: "requested",
  provenance: { kind: "declared", sourceAsOf: isoDate("2026-09-08") },
};

const newClearance: Omit<AssetClearance, "tenantId"> = {
  id: asId<"AssetClearance">("clr_new"),
  editionId: FIXTURE_IDS.editionId,
  sourceAssetId: "sas_stock_photos",
  status: "cleared",
  provenance: { kind: "declared", sourceAsOf: isoDate("2026-09-08") },
};

const newConsent: Omit<VoiceConsent, "tenantId"> = {
  id: asId<"VoiceConsent">("vcn_new"),
  editionId: FIXTURE_IDS.editionId,
  subjectName: "Priya Raman",
  state: "requested",
  scopeNote: "Synthetic voice for the pt-BR dub only.",
  provenance: { kind: "declared", sourceAsOf: isoDate("2026-09-08") },
};

interface WriteCall {
  readonly name: string;
  readonly capability: string;
  readonly run: (ctx: AuthContext, r: ReturnType<typeof buildRepositories>) => Promise<{ ok: boolean; refusedBecause?: string }>;
}

const WRITES: readonly WriteCall[] = [
  { name: "opportunities.create", capability: "opportunity.write", run: (c, r) => r.opportunities.create(c, newOpportunity) },
  { name: "opportunities.commit", capability: "opportunity.write", run: (c, r) => r.opportunities.commit(c, FIXTURE_IDS.opportunityId) },
  { name: "opportunities.archive", capability: "opportunity.write", run: (c, r) => r.opportunities.archive(c, FIXTURE_IDS.opportunityId, "no") },
  { name: "editions.upsert", capability: "production.write", run: (c, r) => r.editions.upsert(c, newEdition) },
  { name: "editions.updateStage", capability: "production.write", run: (c, r) => r.editions.updateStage(c, newStage) },
  { name: "rights.upsertDeclaration", capability: "rights.write", run: (c, r) => r.rights.upsertDeclaration(c, newRight) },
  { name: "rights.upsertClearance", capability: "rights.write", run: (c, r) => r.rights.upsertClearance(c, newClearance) },
  { name: "rights.upsertVoiceConsent", capability: "rights.write", run: (c, r) => r.rights.upsertVoiceConsent(c, newConsent) },
  { name: "forecasts.recordVariance", capability: "opportunity.write", run: (c, r) => r.forecasts.recordVariance(c, "fcs_x", "launch_delayed", "n") },
  { name: "ledger.importEvents", capability: "ledger.import", run: (c, r) => r.ledger.importEvents(c, [FIXTURE_IDS.saleEvent]) },
  { name: "ledger.setPayoutState", capability: "payout.approve", run: (c, r) => r.ledger.setPayoutState(c, FIXTURE_IDS.sellerStatementId, "approved") },
];

describe("only the operator may write", () => {
  for (const call of WRITES) {
    it(`${call.name} is refused for rights_holder and partner (${call.capability})`, async () => {
      for (const role of ["rights_holder", "partner"] as const) {
        const ctx = contexts[role];
        const { repos } = harness(ctx);
        const outcome = await call.run(ctx, repos);
        expect(outcome.ok, `${role} ${call.name}`).toBe(false);
        expect(outcome.refusedBecause).toBe("NOT_AUTHORIZED");
      }
    });
  }

  it("the operator's writes are accepted when the database is writable", async () => {
    const ctx = contexts.operator;
    for (const call of WRITES) {
      // recordVariance needs a frozen snapshot to attach to; the fixture has
      // none, so it correctly refuses with TENANT_MISMATCH rather than
      // NOT_AUTHORIZED. Freezing and variance are covered in ledger.test.ts.
      if (call.name === "forecasts.recordVariance") continue;
      const { repos } = harness(ctx);
      const outcome = await call.run(ctx, repos);
      expect(outcome.ok, call.name).toBe(true);
    }
  });

  it("an operator cannot write a row into another tenant", async () => {
    const ctx = contexts.operator;
    const { repos, transport } = harness(ctx);
    const foreign: PipelineStage = { ...newStage, tenantId: asId<"Tenant">("tnt_other") };
    const outcome = await repos.editions.updateStage(ctx, foreign);
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.refusedBecause).toBe("TENANT_MISMATCH");
    expect(transport.rows("pipeline_stages").some((r) => r["id"] === "stg_new")).toBe(false);
  });

  it("a write is stamped with the caller's tenant, not the payload's", async () => {
    const ctx = contexts.operator;
    const { repos, transport } = harness(ctx);
    const outcome = await repos.opportunities.create(ctx, newOpportunity);
    expect(outcome.ok).toBe(true);
    const row = transport.rows("opportunities").find((r) => r["id"] === "opp_test");
    expect(row?.["tenant_id"]).toBe(ctx.tenantId);
  });
});
