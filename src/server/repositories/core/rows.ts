/**
 * Row encoding.
 *
 * Shape: scoping keys, money and idempotency keys are real columns (so the
 * database can index and constrain them); the rest of each domain object rides
 * in `payload`, exactly as `@/contracts` defines it. Money in a payload is the
 * contract's `{ currency, minor }` string pair, so no floating-point value can
 * enter through either door.
 *
 * These encoders are shared by the seeder and by the read-only in-memory
 * dataset, so both modes see byte-identical rows.
 */
import type {
  AssetClearance, AuditEntry, Course, Edition, JournalEntry, JournalPosting,
  LedgerEvent, LocaleMarket, Money, OfferOwnership, Opportunity, Partner,
  ReconciliationResult, Reviewer, RightsDeclaration, SourceAsset, Statement,
  VoiceConsent,
} from "@/contracts";
import type { AssumptionSet, Experiment, ForecastSnapshot } from "@/contracts";
import type { PipelineStage } from "@/contracts";
import { REPORTING_CURRENCY } from "@/contracts";
import type { CorpusEditionParty, CorpusProvider } from "../../corpus-provider";
import type { Row } from "./transport";

export const TABLES = {
  tenants: "tenants",
  users: "users",
  courses: "courses",
  sourceAssets: "source_assets",
  markets: "locale_markets",
  opportunities: "opportunities",
  editions: "editions",
  editionParties: "edition_parties",
  pipelineStages: "pipeline_stages",
  rightsDeclarations: "rights_declarations",
  assetClearances: "asset_clearances",
  voiceConsents: "voice_consents",
  offerOwnership: "offer_ownership",
  partners: "partners",
  reviewers: "reviewers",
  assumptionSets: "assumption_sets",
  forecastSnapshots: "forecast_snapshots",
  forecastVariances: "forecast_variances",
  experiments: "experiments",
  ledgerEvents: "ledger_events",
  ledgerEventKeys: "ledger_event_keys",
  journalEntries: "journal_entries",
  journalPostings: "journal_postings",
  reconciliation: "reconciliation_results",
  statements: "statements",
  statementLines: "statement_lines",
  auditEntries: "audit_entries",
} as const;

/** The full six-part TransactionKey. transactionId alone is NOT the key. */
export const TRANSACTION_KEY_COLUMNS = [
  "platform_account",
  "event_type",
  "transaction_id",
  "transaction_version",
  "currency",
  "line_id",
] as const;

/* ------------------------------------------------------------- decoding */

export function payloadOf<T>(row: Row | null | undefined): T | null {
  if (!row) return null;
  const payload = row["payload"];
  if (payload === null || typeof payload !== "object") return null;
  return payload as unknown as T;
}

export function payloadsOf<T>(rows: readonly Row[]): readonly T[] {
  const out: T[] = [];
  for (const row of rows) {
    const value = payloadOf<T>(row);
    if (value !== null) out.push(value);
  }
  return out;
}

const str = (row: Row, column: string): string => {
  const value = row[column];
  return typeof value === "string" ? value : "";
};

/* ------------------------------------------------------------- encoding */

const minor = (m: Money): string => m.minor;
const cur = (m: Money): string => m.currency;

export const tenantRow = (t: { id: string; name: string }): Row => ({
  id: t.id, tenant_id: t.id, name: t.name, payload: {},
});

export const userRow = (u: {
  id: string; tenantId: string; role: string; partyId?: string; displayName: string;
}): Row => ({
  id: u.id, tenant_id: u.tenantId, role: u.role,
  party_id: u.partyId ?? null, display_name: u.displayName, payload: {},
});

export const courseRow = (tenantId: string, c: Course): Row => ({
  id: c.id, tenant_id: tenantId, title: c.title,
  source_platform: c.sourcePlatform, source_version: c.sourceVersion,
  list_price_minor: minor(c.listPrice), currency: cur(c.listPrice), payload: c,
});

export const sourceAssetRow = (tenantId: string, a: SourceAsset): Row => ({
  id: a.id, tenant_id: tenantId, course_id: a.courseId, payload: a,
});

export const marketRow = (tenantId: string, m: LocaleMarket): Row => ({
  locale: m.locale, tenant_id: tenantId, currency: m.currency, payload: m,
});

export const opportunityRow = (o: Opportunity): Row => ({
  id: o.id, tenant_id: o.tenantId, course_id: o.courseId, locale: o.locale,
  stage: o.stage, assumption_set_id: o.assumptionSetId, created_at: o.createdAt, payload: o,
});

export const editionRow = (e: Edition): Row => ({
  id: e.id, tenant_id: e.tenantId, opportunity_id: e.opportunityId, tier: e.tier,
  channel: e.channel, status: e.status, source_version: e.sourceVersion, payload: e,
});

export const editionPartyRow = (p: CorpusEditionParty): Row => ({
  tenant_id: p.tenantId, edition_id: p.editionId, party_id: p.partyId, party_role: p.partyRole,
});

export const pipelineStageRow = (s: PipelineStage): Row => ({
  id: s.id, tenant_id: s.tenantId, edition_id: s.editionId, kind: s.kind, status: s.status,
  cost_minor: s.cost.minor, currency: s.cost.currency, payload: s,
});

export const rightsDeclarationRow = (d: RightsDeclaration): Row => ({
  id: d.id, tenant_id: d.tenantId, edition_id: d.editionId, right_kind: d.right,
  territory: d.territory, state: d.state, term_from: d.termFrom, term_to: d.termTo, payload: d,
});

export const assetClearanceRow = (c: AssetClearance): Row => ({
  id: c.id, tenant_id: c.tenantId, edition_id: c.editionId,
  source_asset_id: c.sourceAssetId, status: c.status, payload: c,
});

export const voiceConsentRow = (v: VoiceConsent): Row => ({
  id: v.id, tenant_id: v.tenantId, edition_id: v.editionId, state: v.state, payload: v,
});

export const offerOwnershipRow = (tenantId: string, o: OfferOwnership): Row => ({
  edition_id: o.editionId, tenant_id: tenantId, payload: o,
});

export const partnerRow = (p: Partner, partyId?: string): Row => ({
  id: p.id, tenant_id: p.tenantId, locale: p.locale,
  party_id: partyId ?? null, contactable: p.contactable, payload: p,
});

export const reviewerRow = (r: Reviewer): Row => ({
  id: r.id, tenant_id: r.tenantId, locale: r.locale,
  hourly_rate_minor: minor(r.hourlyRate), currency: cur(r.hourlyRate), payload: r,
});

export const assumptionSetRow = (a: AssumptionSet): Row => ({
  id: a.id, tenant_id: a.tenantId, name: a.name, version: a.version, payload: a,
});

export const forecastSnapshotRow = (s: ForecastSnapshot): Row => ({
  id: s.id, tenant_id: s.tenantId, opportunity_id: s.opportunityId,
  edition_id: s.editionId ?? null, as_of: s.asOf, seed: s.seed, draws: s.draws,
  engine_version: s.engineVersion, corpus_version: s.corpusVersion,
  rule_snapshot_id: s.ruleSnapshotId,
  input_canonical_json: s.inputCanonicalJson,
  rule_canonical_json: s.ruleCanonicalJson,
  sha256: s.sha256, result: s.result, frozen_at: s.frozenAt, payload: s,
});

export const experimentRow = (e: Experiment): Row => ({
  id: e.id, tenant_id: e.tenantId, opportunity_id: e.opportunityId, decision: e.decision,
  loss_limit_minor: minor(e.lossLimit), currency: cur(e.lossLimit), payload: e,
});

/** Every party named by an event: the explicit partyId plus every line's partyId. */
export function partyIdsOf(event: LedgerEvent): readonly string[] {
  const ids = new Set<string>();
  if (event.kind === "payout_marked" || event.kind === "withholding_declared") ids.add(event.partyId);
  if (event.kind === "sale_reported" || event.kind === "refund_reported" || event.kind === "chargeback_reported") {
    for (const line of event.lines) if (line.partyId) ids.add(line.partyId);
  }
  return [...ids];
}

function eventCurrency(event: LedgerEvent): string {
  switch (event.kind) {
    case "sale_reported":
      return event.gross.currency;
    case "refund_reported":
    case "chargeback_reported":
      return event.lines[0]?.amount.currency ?? REPORTING_CURRENCY;
    default:
      return event.amount.currency;
  }
}

/**
 * Sale, refund and chargeback events carry LINES, not one scalar amount, so
 * `amount_minor` is null for them; the lines live in the payload and the
 * reported net is derived from them. Reserve, payout and withholding events
 * carry a single amount.
 */
function eventAmountMinor(event: LedgerEvent): string | null {
  switch (event.kind) {
    case "sale_reported":
    case "refund_reported":
    case "chargeback_reported":
      return null;
    default:
      return event.amount.minor;
  }
}

export const ledgerEventRow = (event: LedgerEvent): Row => ({
  id: event.id,
  tenant_id: event.tenantId,
  edition_id: event.editionId,
  kind: event.kind,
  occurred_at: event.occurredAt,
  imported_at: event.importedAt,
  currency: eventCurrency(event),
  amount_minor: eventAmountMinor(event),
  gross_minor: event.kind === "sale_reported" ? event.gross.minor : null,
  party_ids: partyIdsOf(event),
  payload: event,
});

export const ledgerEventKeyRows = (event: LedgerEvent): readonly Row[] =>
  event.keys.map((k) => ({
    tenant_id: event.tenantId,
    event_id: event.id,
    platform_account: k.platformAccount,
    event_type: k.eventType,
    transaction_id: k.transactionId,
    transaction_version: k.transactionVersion,
    currency: k.currency,
    line_id: k.lineId,
  }));

export const journalEntryRow = (j: JournalEntry): Row => ({
  id: j.id, tenant_id: j.tenantId, edition_id: j.editionId,
  source_event_id: j.sourceEventId, occurred_at: j.occurredAt, narrative: j.narrative, payload: j,
});

export const journalPostingRows = (j: JournalEntry): readonly Row[] =>
  j.postings.map((p: JournalPosting, i: number) => ({
    id: `${j.id}#${i}`, tenant_id: j.tenantId, journal_entry_id: j.id, ordinal: i,
    account: p.account, amount_minor: p.amount.minor, currency: p.amount.currency,
    party_id: p.partyId ?? null, memo: p.memo ?? null,
  }));

export const reconciliationRow = (
  tenantId: string,
  editionId: string,
  partyIds: readonly string[],
  r: ReconciliationResult,
): Row => ({
  event_id: r.eventId, tenant_id: tenantId, edition_id: editionId,
  status: r.status, reason_code: r.reasonCode, currency: r.reportedNet.currency,
  reported_net_minor: r.reportedNet.minor,
  quoted_net_minor: r.quotedNet?.minor ?? null,
  variance_minor: r.variance?.minor ?? null,
  age_days: r.ageDays, note: r.note ?? null,
  party_ids: partyIds,
  payload: r,
});

export const statementRow = (s: Statement): Row => ({
  id: s.id, tenant_id: s.tenantId, party_id: s.partyId, party_name: s.partyName,
  period_from: s.periodFrom, period_to: s.periodTo, currency: s.netPayable.currency,
  gross_earned_minor: s.grossEarned.minor,
  refunds_reversed_minor: s.refundsReversed.minor,
  withholding_declared_minor: s.withholdingDeclared.minor,
  net_payable_minor: s.netPayable.minor,
  payout_state: s.payoutState,
  excluded_unreconciled_count: s.excludedUnreconciledCount,
  payload: s,
});

export const statementLineRows = (s: Statement): readonly Row[] =>
  s.lines.map((l, i) => ({
    id: `${s.id}#${i}`, tenant_id: s.tenantId, statement_id: s.id, ordinal: i,
    label: l.label, account: l.account, amount_minor: l.amount.minor,
    currency: l.amount.currency, event_count: l.eventCount,
  }));

export const auditEntryRow = (e: AuditEntry): Row => ({
  id: e.id, tenant_id: e.tenantId, at: e.at, actor: e.actor,
  area: e.area, action: e.action, subject_id: e.subjectId, detail: e.detail,
});

/** Read side for the two tables whose payload is not the whole object. */
export const reconciliationFromRow = (row: Row): ReconciliationResult | null =>
  payloadOf<ReconciliationResult>(row);

export const auditEntryFromRow = (row: Row): AuditEntry => ({
  id: str(row, "id"),
  tenantId: str(row, "tenant_id"),
  at: str(row, "at"),
  actor: str(row, "actor"),
  area: str(row, "area") as AuditEntry["area"],
  action: str(row, "action"),
  subjectId: str(row, "subject_id"),
  detail: str(row, "detail"),
});

/* --------------------------------------------------- corpus -> row tables */

export type TableRows = Readonly<Record<string, readonly Row[]>>;

/**
 * The single corpus -> rows translation, used by BOTH the seeder (which writes
 * these rows to Postgres) and the read-only dataset (which serves them from
 * memory). One translation means the two modes cannot drift.
 */
export function rowsFromCorpus(corpus: CorpusProvider): TableRows {
  const tenantOf = (id: string): string => id;
  const journals = corpus.journals;
  const eventEdition = new Map<string, string>();
  const eventParties = new Map<string, readonly string[]>();
  for (const event of corpus.ledgerEvents) {
    eventEdition.set(event.id, event.editionId);
    eventParties.set(event.id, partyIdsOf(event));
  }

  return {
    [TABLES.tenants]: corpus.tenants.map(tenantRow),
    [TABLES.users]: corpus.users.map(userRow),
    [TABLES.courses]: corpus.courses.map((c) => courseRow(defaultTenant(corpus), c)),
    [TABLES.sourceAssets]: corpus.sourceAssets.map((a) => sourceAssetRow(defaultTenant(corpus), a)),
    [TABLES.markets]: corpus.markets.map((m) => marketRow(defaultTenant(corpus), m)),
    [TABLES.opportunities]: corpus.opportunities.map(opportunityRow),
    [TABLES.editions]: corpus.editions.map(editionRow),
    [TABLES.editionParties]: corpus.editionParties.map(editionPartyRow),
    [TABLES.pipelineStages]: corpus.pipelineStages.map(pipelineStageRow),
    [TABLES.rightsDeclarations]: corpus.rightsDeclarations.map(rightsDeclarationRow),
    [TABLES.assetClearances]: corpus.assetClearances.map(assetClearanceRow),
    [TABLES.voiceConsents]: corpus.voiceConsents.map(voiceConsentRow),
    [TABLES.offerOwnership]: corpus.offerOwnership.map((o) => offerOwnershipRow(defaultTenant(corpus), o)),
    [TABLES.partners]: corpus.partners.map((p) => partnerRow(p, partyIdForPartner(corpus, p))),
    [TABLES.reviewers]: corpus.reviewers.map(reviewerRow),
    [TABLES.assumptionSets]: corpus.assumptionSets.map(assumptionSetRow),
    [TABLES.forecastSnapshots]: corpus.forecastSnapshots.map(forecastSnapshotRow),
    [TABLES.forecastVariances]: [],
    [TABLES.experiments]: corpus.experiments.map(experimentRow),
    [TABLES.ledgerEvents]: corpus.ledgerEvents.map(ledgerEventRow),
    [TABLES.ledgerEventKeys]: corpus.ledgerEvents.flatMap((e) => [...ledgerEventKeyRows(e)]),
    [TABLES.journalEntries]: journals.map(journalEntryRow),
    [TABLES.journalPostings]: journals.flatMap((j) => [...journalPostingRows(j)]),
    [TABLES.reconciliation]: corpus.reconciliation.map((r) =>
      reconciliationRow(
        defaultTenant(corpus),
        eventEdition.get(r.eventId) ?? "",
        eventParties.get(r.eventId) ?? [],
        r,
      ),
    ),
    [TABLES.statements]: corpus.statements.map(statementRow),
    [TABLES.statementLines]: corpus.statements.flatMap((s) => [...statementLineRows(s)]),
    [TABLES.auditEntries]: corpus.auditEntries.map(auditEntryRow),
  };

  function defaultTenant(c: CorpusProvider): string {
    return tenantOf(c.tenants[0]?.id ?? "tnt_demo");
  }
}

/** A partner is party-scoped only when the corpus gives it a party identity. */
function partyIdForPartner(corpus: CorpusProvider, partner: Partner): string | undefined {
  const match = corpus.editionParties.find((p) => p.partyId === partner.id);
  return match?.partyId;
}
