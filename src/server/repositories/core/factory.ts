/**
 * The one repository implementation.
 *
 * There is a single body of repository logic, parameterised by a transport and
 * a `writable` flag. `supabase/` supplies a PostgREST transport with
 * writable=true; `readonly/` supplies an in-memory transport over the injected
 * corpus with writable=false. Two code paths would eventually disagree about
 * what a rights holder can see; one cannot.
 *
 * Order of refusal on every write:
 *   1. not writable        -> READ_ONLY_DEMO   (visible refusal, never a drop)
 *   2. missing capability  -> NOT_AUTHORIZED
 *   3. wrong tenant/party  -> TENANT_MISMATCH
 *   4. domain rule         -> FROZEN_SNAPSHOT / the specific code
 *
 * Reads never throw. An unauthorized read yields an empty list or null, because
 * the scoped transport reaches no rows — not because a UI hid something.
 */
import { randomUUID } from "node:crypto";
import type {
  AssetClearance, AuditEntry, AuditRepository, AuthContext, CatalogRepository,
  Course, Edition, EditionRepository, ForecastRepository,
  ImportSummary, JournalEntry, LedgerEvent, LedgerEventId, LedgerRepository,
  LocaleMarket, OfferOwnership, Opportunity, OpportunityId,
  OpportunityRepository, Partner, PartnerId, PartnerRepository, PayoutState,
  ReconciliationResult, Repositories, Reviewer, RightsDeclaration,
  RightsRepository, SourceAsset, Statement, VoiceConsent, WriteOutcome,
} from "@/contracts";
import type { AssumptionSet, Experiment, ForecastSnapshot, VarianceCause } from "@/contracts";
import type { PipelineStage } from "@/contracts";
import { accepted, isoInstant, refused } from "@/contracts";
import { canAny, checkCapability } from "../../auth/capabilities";
import {
  getSettlementValidator,
  type SettlementValidator,
} from "../../reconciliation-provider";
import { ScopedTransport } from "./scope";
import { payoutTransitionRefusal } from "./payout-state";
import {
  TABLES, TRANSACTION_KEY_COLUMNS, auditEntryFromRow, auditEntryRow,
  assetClearanceRow, editionRow, forecastSnapshotRow, ledgerEventKeyRows,
  ledgerEventRow, opportunityRow, partyIdsOf, payloadOf, payloadsOf,
  reconciliationRow, rightsDeclarationRow, voiceConsentRow,
} from "./rows";
import { eq, type Transport } from "./transport";

export interface RepositoryOptions {
  readonly ctx: AuthContext;
  readonly transport: Transport;
  readonly writable: boolean;
  readonly validator?: SettlementValidator;
  /** Injected so tests are deterministic. */
  readonly now?: () => string;
  readonly newId?: (prefix: string) => string;
}

const nowInstant = (): string => new Date().toISOString();

/** Any read capability at all is enough for reference data. */
const CATALOG_READERS = ["opportunity.read", "rights.read", "production.read"] as const;

export function buildRepositories(options: RepositoryOptions): Repositories {
  const { ctx, writable } = options;
  const db = new ScopedTransport(options.transport, ctx);
  const validator = options.validator ?? getSettlementValidator();
  const now = options.now ?? nowInstant;
  const newId = options.newId ?? ((prefix: string) => `${prefix}_${randomUUID()}`);

  /** Step 1 and 2 of the refusal order, in one place so no write can skip them. */
  function guard<T>(capability: Parameters<typeof checkCapability>[1]): WriteOutcome<T> | null {
    if (!writable) return refused<T>("READ_ONLY_DEMO");
    return checkCapability<T>(ctx, capability);
  }

  /* ------------------------------------------------------------- catalog */

  /**
   * The catalogue is REFERENCE DATA: it describes the world (which courses
   * exist, what is embedded in them, which markets exist), not any
   * counterparty's money, rights or statements. It is tenant-scoped and
   * readable by every role that has any read capability at all. That exception
   * is declared on the ScopeSpec (`reference: true`) and its table set is
   * asserted by the authorization test, so nobody can quietly extend it to a
   * table that does carry party data.
   */
  const catalog: CatalogRepository = {
    async listCourses() {
      if (!canAny(ctx, CATALOG_READERS)) return [];
      return payloadsOf<Course>(await db.select({ table: TABLES.courses, reference: true }));
    },
    async getCourse(_ctx, id) {
      if (!canAny(ctx, CATALOG_READERS)) return null;
      return payloadOf<Course>(await db.selectOne({ table: TABLES.courses, reference: true, id }));
    },
    async listSourceAssets(_ctx, courseId) {
      if (!canAny(ctx, CATALOG_READERS)) return [];
      const rows = await db.select({
        table: TABLES.sourceAssets,
        reference: true,
        filters: [eq("course_id", courseId)],
      });
      return payloadsOf<SourceAsset>(rows);
    },
    async listMarkets() {
      if (!canAny(ctx, CATALOG_READERS)) return [];
      return payloadsOf<LocaleMarket>(await db.select({ table: TABLES.markets, reference: true }));
    },
  };

  /* -------------------------------------------------------- opportunities */

  const opportunities: OpportunityRepository = {
    async list(_ctx, filter) {
      if (!canAny(ctx, ["opportunity.read"])) return [];
      const rows = await db.select({
        table: TABLES.opportunities,
        filters: filter?.stage ? [eq("stage", filter.stage)] : [],
      });
      return payloadsOf<Opportunity>(rows);
    },
    async get(_ctx, id) {
      if (!canAny(ctx, ["opportunity.read"])) return null;
      return payloadOf<Opportunity>(
        await db.selectOne({ table: TABLES.opportunities, id }),
      );
    },
    async create(_ctx, input) {
      const denied = guard<Opportunity>("opportunity.write");
      if (denied) return denied;
      const opportunity: Opportunity = {
        ...input,
        id: newId("opp") as OpportunityId,
        tenantId: ctx.tenantId,
        createdAt: isoInstant(now()),
      };
      await db.upsert(TABLES.opportunities, [opportunityRow(opportunity)], ["id"]);
      return accepted(opportunity);
    },
    async commit(_ctx, id) {
      const denied = guard<Opportunity>("opportunity.write");
      if (denied) return denied;
      const current = await opportunities.get(ctx, id);
      if (!current) return refused<Opportunity>("TENANT_MISMATCH", `opportunity ${id}`);
      const next: Opportunity = { ...current, stage: "committed", committedAt: isoInstant(now()) };
      await db.upsert(TABLES.opportunities, [opportunityRow(next)], ["id"]);
      return accepted(next);
    },
    async archive(_ctx, id, reason) {
      const denied = guard<Opportunity>("opportunity.write");
      if (denied) return denied;
      const current = await opportunities.get(ctx, id);
      if (!current) return refused<Opportunity>("TENANT_MISMATCH", `opportunity ${id}`);
      const next: Opportunity = { ...current, stage: "archived", archivedReason: reason };
      await db.upsert(TABLES.opportunities, [opportunityRow(next)], ["id"]);
      return accepted(next);
    },
  };

  /* -------------------------------------------------------------- editions */

  const editions: EditionRepository = {
    async list(_ctx, filter) {
      if (!canAny(ctx, ["production.read", "opportunity.read"])) return [];
      const rows = await db.select({
        table: TABLES.editions,
        editionColumn: "id",
        filters: filter?.opportunityId ? [eq("opportunity_id", filter.opportunityId)] : [],
      });
      return payloadsOf<Edition>(rows);
    },
    async get(_ctx, id) {
      if (!canAny(ctx, ["production.read", "opportunity.read"])) return null;
      return payloadOf<Edition>(
        await db.selectOne({ table: TABLES.editions, editionColumn: "id", id }),
      );
    },
    async upsert(_ctx, edition) {
      const denied = guard<Edition>("production.write");
      if (denied) return denied;
      const value: Edition = { ...edition, tenantId: ctx.tenantId };
      await db.upsert(TABLES.editions, [editionRow(value)], ["id"]);
      return accepted(value);
    },
    async listStages(_ctx, editionId) {
      if (!canAny(ctx, ["production.read", "opportunity.read"])) return [];
      const rows = await db.select({
        table: TABLES.pipelineStages,
        editionColumn: "edition_id",
        filters: [eq("edition_id", editionId)],
      });
      return payloadsOf<PipelineStage>(rows);
    },
    async updateStage(_ctx, stage) {
      const denied = guard<PipelineStage>("production.write");
      if (denied) return denied;
      if (stage.tenantId !== ctx.tenantId) {
        return refused<PipelineStage>("TENANT_MISMATCH", `stage ${stage.id}`);
      }
      const value: PipelineStage = { ...stage, tenantId: ctx.tenantId };
      await db.upsert(TABLES.pipelineStages, [
        {
          id: value.id, tenant_id: ctx.tenantId, edition_id: value.editionId,
          kind: value.kind, status: value.status,
          cost_minor: value.cost.minor, currency: value.cost.currency, payload: value,
        },
      ], ["id"]);
      return accepted(value);
    },
    async getOwnership(_ctx, editionId) {
      if (!canAny(ctx, ["production.read", "opportunity.read"])) return null;
      const row = await db.selectOne({
        table: TABLES.offerOwnership,
        editionColumn: "edition_id",
        idColumn: "edition_id",
        id: editionId,
      });
      return payloadOf<OfferOwnership>(row);
    },
  };

  /* ---------------------------------------------------------------- rights */

  const rights: RightsRepository = {
    async listDeclarations(_ctx, editionId) {
      if (!canAny(ctx, ["rights.read"])) return [];
      const rows = await db.select({
        table: TABLES.rightsDeclarations,
        editionColumn: "edition_id",
        filters: [eq("edition_id", editionId)],
      });
      return payloadsOf<RightsDeclaration>(rows);
    },
    async upsertDeclaration(_ctx, d) {
      const denied = guard<RightsDeclaration>("rights.write");
      if (denied) return denied;
      const value: RightsDeclaration = { ...d, tenantId: ctx.tenantId };
      await db.upsert(TABLES.rightsDeclarations, [rightsDeclarationRow(value)], ["id"]);
      return accepted(value);
    },
    async listClearances(_ctx, editionId) {
      if (!canAny(ctx, ["rights.read"])) return [];
      const rows = await db.select({
        table: TABLES.assetClearances,
        editionColumn: "edition_id",
        filters: [eq("edition_id", editionId)],
      });
      return payloadsOf<AssetClearance>(rows);
    },
    async upsertClearance(_ctx, c) {
      const denied = guard<AssetClearance>("rights.write");
      if (denied) return denied;
      const value: AssetClearance = { ...c, tenantId: ctx.tenantId };
      await db.upsert(TABLES.assetClearances, [assetClearanceRow(value)], ["id"]);
      return accepted(value);
    },
    async getVoiceConsent(_ctx, editionId) {
      if (!canAny(ctx, ["rights.read"])) return null;
      const rows = await db.select({
        table: TABLES.voiceConsents,
        editionColumn: "edition_id",
        filters: [eq("edition_id", editionId)],
        limit: 1,
      });
      return payloadOf<VoiceConsent>(rows[0]);
    },
    async upsertVoiceConsent(_ctx, v) {
      const denied = guard<VoiceConsent>("rights.write");
      if (denied) return denied;
      const value: VoiceConsent = { ...v, tenantId: ctx.tenantId };
      await db.upsert(TABLES.voiceConsents, [voiceConsentRow(value)], ["id"]);
      return accepted(value);
    },
  };

  /* -------------------------------------------------------------- partners */

  const partners: PartnerRepository = {
    async list(_ctx, filter) {
      if (!canAny(ctx, ["partner.read"])) return [];
      const rows = await db.select({
        table: TABLES.partners,
        partyColumn: "party_id",
        filters: filter?.locale ? [eq("locale", filter.locale)] : [],
      });
      return payloadsOf<Partner>(rows);
    },
    async get(_ctx, id: PartnerId) {
      if (!canAny(ctx, ["partner.read"])) return null;
      return payloadOf<Partner>(
        await db.selectOne({ table: TABLES.partners, partyColumn: "party_id", id }),
      );
    },
    async listReviewers(_ctx, locale) {
      if (!canAny(ctx, ["partner.read"])) return [];
      const rows = await db.select({
        table: TABLES.reviewers,
        filters: locale ? [eq("locale", locale)] : [],
      });
      return payloadsOf<Reviewer>(rows);
    },
  };

  /* ------------------------------------------------------------- forecasts */

  const forecasts: ForecastRepository = {
    async listSnapshots(_ctx, opportunityId) {
      if (!canAny(ctx, ["opportunity.read"])) return [];
      const rows = await db.select({
        table: TABLES.forecastSnapshots,
        filters: opportunityId ? [eq("opportunity_id", opportunityId)] : [],
      });
      return payloadsOf<ForecastSnapshot>(rows);
    },
    async getSnapshot(_ctx, id) {
      if (!canAny(ctx, ["opportunity.read"])) return null;
      return payloadOf<ForecastSnapshot>(
        await db.selectOne({ table: TABLES.forecastSnapshots, id }),
      );
    },
    /**
     * A frozen forecast cannot be overwritten. This refuses BEFORE writing;
     * migration 0002 also refuses in the database, because an invariant that
     * only holds when the application remembers it is not an invariant.
     */
    async freeze(_ctx, snapshot) {
      const denied = guard<ForecastSnapshot>("opportunity.write");
      if (denied) return denied;
      const existing = await forecasts.getSnapshot(ctx, snapshot.id);
      if (existing) {
        return refused<ForecastSnapshot>(
          "FROZEN_SNAPSHOT",
          `snapshot ${snapshot.id} was frozen at ${existing.frozenAt} with digest ${existing.sha256}`,
        );
      }
      const value: ForecastSnapshot = { ...snapshot, tenantId: ctx.tenantId };
      await db.upsert(TABLES.forecastSnapshots, [forecastSnapshotRow(value)], ["id"]);
      return accepted(value);
    },
    async listAssumptionSets() {
      if (!canAny(ctx, ["opportunity.read"])) return [];
      return payloadsOf<AssumptionSet>(await db.select({ table: TABLES.assumptionSets }));
    },
    async getAssumptionSet(_ctx, id) {
      if (!canAny(ctx, ["opportunity.read"])) return null;
      return payloadOf<AssumptionSet>(await db.selectOne({ table: TABLES.assumptionSets, id }));
    },
    async listExperiments() {
      if (!canAny(ctx, ["opportunity.read"])) return [];
      return payloadsOf<Experiment>(await db.select({ table: TABLES.experiments }));
    },
    async recordVariance(_ctx, snapshotId: string, cause: VarianceCause, note: string) {
      const denied = guard<void>("opportunity.write");
      if (denied) return denied;
      const snapshot = await forecasts.getSnapshot(ctx, snapshotId);
      if (!snapshot) return refused<void>("TENANT_MISMATCH", `snapshot ${snapshotId}`);
      await db.upsert(TABLES.forecastVariances, [{
        id: newId("fv"), tenant_id: ctx.tenantId, snapshot_id: snapshotId,
        cause, note, recorded_at: now(),
      }], ["id"]);
      return accepted<void>(undefined);
    },
  };

  /* ---------------------------------------------------------------- ledger */

  const ledger: LedgerRepository = {
    async listEvents(_ctx, filter) {
      if (!canAny(ctx, ["ledger.read"])) return [];
      const rows = await db.select({
        table: TABLES.ledgerEvents,
        partyArrayColumn: "party_ids",
        filters: filter?.editionId ? [eq("edition_id", filter.editionId)] : [],
      });
      return payloadsOf<LedgerEvent>(rows);
    },
    async getEvent(_ctx, id: LedgerEventId) {
      if (!canAny(ctx, ["ledger.read"])) return null;
      return payloadOf<LedgerEvent>(
        await db.selectOne({ table: TABLES.ledgerEvents, partyArrayColumn: "party_ids", id }),
      );
    },

    /**
     * IDEMPOTENT ON THE FULL SIX-PART TRANSACTION KEY.
     *
     * The keys go in first, ignoring conflicts. If none of an event's keys were
     * new, the event has already been imported and is counted as a duplicate;
     * nothing is written for it. Re-importing the same file therefore inserts
     * zero rows.
     *
     * IMPORTED AMOUNTS ARE AUTHORITATIVE: the reconciliation classification is
     * recorded ALONGSIDE the event and never gates it. A missing rule produces
     * `unvalidated`, which is a result, not an error.
     */
    async importEvents(_ctx, events) {
      const denied = guard<ImportSummary>("ledger.import");
      if (denied) return denied;

      const foreign = events.find((e) => e.tenantId !== ctx.tenantId);
      if (foreign) {
        return refused<ImportSummary>("TENANT_MISMATCH", `event ${foreign.id} belongs to ${foreign.tenantId}`);
      }

      let inserted = 0;
      let duplicates = 0;
      let matched = 0;
      let variance = 0;
      let unvalidated = 0;

      for (const event of events) {
        const keyRows = ledgerEventKeyRows(event);
        if (keyRows.length > 0) {
          const result = await db.insertIgnoringConflicts(
            TABLES.ledgerEventKeys, keyRows, TRANSACTION_KEY_COLUMNS,
          );
          if (result.inserted === 0) {
            duplicates += 1;
            continue;
          }
        }
        await db.upsert(TABLES.ledgerEvents, [ledgerEventRow(event)], ["id"]);

        const outcome: ReconciliationResult = validator.validate(event);
        await db.upsert(
          TABLES.reconciliation,
          [reconciliationRow(ctx.tenantId, event.editionId, partyIdsOf(event), outcome)],
          ["tenant_id", "event_id"],
        );

        if (outcome.status === "matched") matched += 1;
        else if (outcome.status === "variance") variance += 1;
        else unvalidated += 1;
        inserted += 1;
      }

      return accepted<ImportSummary>({
        received: events.length,
        inserted,
        duplicates,
        matched,
        variance,
        unvalidated,
      });
    },

    async listJournals(_ctx, filter) {
      if (!canAny(ctx, ["ledger.read"])) return [];
      const rows = await db.select({
        table: TABLES.journalEntries,
        editionColumn: "edition_id",
        filters: filter?.editionId ? [eq("edition_id", filter.editionId)] : [],
      });
      return payloadsOf<JournalEntry>(rows);
    },
    async listReconciliation(_ctx, filter) {
      if (!canAny(ctx, ["ledger.read"])) return [];
      const rows = await db.select({
        table: TABLES.reconciliation,
        partyArrayColumn: "party_ids",
        filters: filter?.editionId ? [eq("edition_id", filter.editionId)] : [],
      });
      return payloadsOf<ReconciliationResult>(rows);
    },

    /**
     * A rights holder and a partner see ONLY their own statement. That is the
     * whole audience projection, and it is a `party_id` predicate here — not a
     * hidden link in a navigation bar.
     */
    async listStatements() {
      if (!canAny(ctx, ["statement.read.all", "statement.read.own"])) return [];
      const rows = await db.select({ table: TABLES.statements, partyColumn: "party_id" });
      return payloadsOf<Statement>(rows);
    },
    async getStatement(_ctx, id) {
      if (!canAny(ctx, ["statement.read.all", "statement.read.own"])) return null;
      return payloadOf<Statement>(
        await db.selectOne({ table: TABLES.statements, partyColumn: "party_id", id }),
      );
    },

    /**
     * Record-keeping only. Crosscourse never transmits funds; approving a
     * payout here records a decision and moves no money anywhere.
     */
    async setPayoutState(_ctx, statementId: string, state: PayoutState) {
      const denied = guard<Statement>("payout.approve");
      if (denied) return denied;
      const current = await ledger.getStatement(ctx, statementId);
      if (!current) return refused<Statement>("TENANT_MISMATCH", `statement ${statementId}`);
      const illegal = payoutTransitionRefusal(current.payoutState, state);
      if (illegal) return refused<Statement>("NOT_AUTHORIZED", illegal);
      const next: Statement = { ...current, payoutState: state };
      await db.update({
        table: TABLES.statements,
        partyColumn: "party_id",
        filters: [eq("id", statementId)],
        patch: { payout_state: state, payload: next },
      });
      return accepted(next);
    },
  };

  /* ----------------------------------------------------------------- audit */

  const audit: AuditRepository = {
    async list(_ctx, limit) {
      if (!canAny(ctx, ["admin.settings"])) return [];
      const rows = await db.select({
        table: TABLES.auditEntries,
        order: { column: "at", ascending: false },
        limit,
      });
      return rows.map(auditEntryFromRow);
    },
    /**
     * Any authenticated role may record its OWN action: the actor and tenant
     * are taken from the AuthContext, never from the caller's payload, so this
     * cannot be used to forge another party's history.
     */
    async record(_ctx, entry) {
      if (!writable) return refused<void>("READ_ONLY_DEMO");
      const value: AuditEntry = {
        ...entry,
        id: newId("aud"),
        tenantId: ctx.tenantId,
        at: now(),
        actor: `${ctx.displayName} (${ctx.role})`,
      };
      await db.upsert(TABLES.auditEntries, [auditEntryRow(value)], ["id"]);
      return accepted<void>(undefined);
    },
  };

  return { catalog, opportunities, editions, rights, partners, forecasts, ledger, audit, writable };
}
