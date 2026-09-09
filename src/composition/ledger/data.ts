/**
 * Where the ledger surfaces get their data.
 *
 * Every read goes through a `Repositories` object, so tenancy and audience are
 * enforced in the repository layer and not by anything on this page. A role
 * without `ledger.read` gets an empty list from storage — the page then says so
 * out loud, because a hidden nav item is not authorization.
 *
 * Composition order, most authoritative first:
 *   1. a configured database          -> the live repositories
 *   2. an injected corpus provider    -> the live (read-only) repositories
 *   3. neither                        -> read-only repositories over the
 *      ledger's own derived demo corpus, which is the shipped report run
 *      through the same importer the import surface uses.
 */
import type {
  AuthContext, JournalEntry, LedgerEvent, LedgerEventId, ReconciliationResult, Repositories,
} from "@/contracts";
import { can } from "@/contracts";
import { repositories } from "@/server";
import { createReadOnlyRepositories } from "@/server/repositories";
import { getCorpusProvider } from "@/server/corpus-provider";
import { demoLedgerCorpus, demoSourceRow } from "./demo-corpus";
import {
  applyLedgerFilter, toLedgerRows, tallyKinds, totalsByCurrency,
  type LedgerFilter, type LedgerRowView, type KindTally, type LedgerTotals,
} from "./ledger-model";
import { journalView, summariseJournals, type JournalSummary, type JournalView } from "./journal-model";
import {
  attributeVariance, summariseReconciliation, waterfallOf,
  type AttributionLine, type ReconciliationSummary, type WaterfallAmounts,
} from "./reconciliation-model";
import { quoteReportedSale, type QuotedSale } from "./settlement";

export function ledgerRepositories(ctx: AuthContext): Repositories {
  const live = repositories(ctx);
  if (live.writable) return live;
  if (getCorpusProvider().corpusVersion !== "empty") return live;
  return createReadOnlyRepositories(ctx, demoLedgerCorpus());
}

/** Whether the demo fallback is the source for this request. */
export function ledgerSourceIsDemoCorpus(ctx: AuthContext): boolean {
  const live = repositories(ctx);
  return !live.writable && getCorpusProvider().corpusVersion === "empty";
}

export interface EditionOption {
  readonly id: string;
  readonly label: string;
}

async function editionLabels(
  repos: Repositories,
  ctx: AuthContext,
): Promise<{ map: Map<string, string>; options: EditionOption[] }> {
  const map = new Map<string, string>();
  const options: EditionOption[] = [];
  if (!can(ctx, "opportunity.read")) return { map, options };
  const [editions, opportunities] = await Promise.all([
    repos.editions.list(ctx),
    repos.opportunities.list(ctx),
  ]);
  const titles = new Map(opportunities.map((o) => [String(o.id), o.title]));
  for (const edition of editions) {
    const label = titles.get(String(edition.opportunityId)) ?? String(edition.id);
    map.set(String(edition.id), label);
    options.push({ id: String(edition.id), label });
  }
  options.sort((a, b) => a.label.localeCompare(b.label));
  return { map, options };
}

/* ------------------------------------------------------------- /ledger */

export interface LedgerPageData {
  readonly canRead: boolean;
  readonly rows: readonly LedgerRowView[];
  readonly allRowCount: number;
  readonly tally: readonly KindTally[];
  readonly totals: readonly LedgerTotals[];
  readonly editions: readonly EditionOption[];
  readonly fromDemoCorpus: boolean;
}

export async function loadLedger(ctx: AuthContext, filter: LedgerFilter): Promise<LedgerPageData> {
  const repos = ledgerRepositories(ctx);
  const canRead = can(ctx, "ledger.read");
  const [events, reconciliation, labels] = await Promise.all([
    repos.ledger.listEvents(ctx),
    repos.ledger.listReconciliation(ctx),
    editionLabels(repos, ctx),
  ]);
  const all = toLedgerRows(events, { editionLabels: labels.map, reconciliation });
  const rows = applyLedgerFilter(all, filter);
  return {
    canRead,
    rows: [...rows].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)),
    allRowCount: all.length,
    tally: tallyKinds(all),
    totals: totalsByCurrency(rows),
    editions: labels.options,
    fromDemoCorpus: ledgerSourceIsDemoCorpus(ctx),
  };
}

/* ----------------------------------------------------- /ledger/journals */

export interface JournalsPageData {
  readonly canRead: boolean;
  readonly views: readonly JournalView[];
  readonly summary: JournalSummary;
  readonly editions: readonly EditionOption[];
  readonly totalJournals: number;
}

export async function loadJournals(
  ctx: AuthContext,
  filter: { readonly editionId?: string; readonly limit?: number },
): Promise<JournalsPageData> {
  const repos = ledgerRepositories(ctx);
  const [journals, events, labels] = await Promise.all([
    repos.ledger.listJournals(ctx),
    repos.ledger.listEvents(ctx),
    editionLabels(repos, ctx),
  ]);
  const kinds = new Map<string, LedgerEvent["kind"]>(events.map((e) => [String(e.id), e.kind]));
  const filtered: readonly JournalEntry[] =
    filter.editionId === undefined
      ? journals
      : journals.filter((j) => String(j.editionId) === filter.editionId);
  const ordered = [...filtered].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
  const views = ordered.map((entry) => journalView(entry, kinds.get(String(entry.sourceEventId)) ?? "unknown"));
  const limit = filter.limit ?? 60;
  return {
    canRead: can(ctx, "ledger.read"),
    views: views.slice(0, limit),
    // The invariant is asserted across EVERY journal in scope, not just the page.
    summary: summariseJournals(views),
    editions: labels.options,
    totalJournals: views.length,
  };
}

/* ----------------------------------------------- /ledger/reconciliation */

export interface ReconciliationRowView {
  readonly result: ReconciliationResult;
  readonly kindLabel: string;
  readonly editionLabel: string;
  readonly occurredAt: string;
}

export interface ReconciliationPageData {
  readonly canRead: boolean;
  readonly summary: ReconciliationSummary;
  readonly rows: readonly ReconciliationRowView[];
  readonly shown: number;
  readonly matching: number;
  readonly editions: readonly EditionOption[];
}

export async function loadReconciliation(
  ctx: AuthContext,
  filter: { readonly editionId?: string; readonly status?: ReconciliationResult["status"]; readonly limit?: number },
): Promise<ReconciliationPageData> {
  const repos = ledgerRepositories(ctx);
  const [results, events, labels] = await Promise.all([
    repos.ledger.listReconciliation(ctx),
    repos.ledger.listEvents(ctx),
    editionLabels(repos, ctx),
  ]);
  const rowsByEvent = new Map(toLedgerRows(events, { editionLabels: labels.map }).map((r) => [String(r.id), r]));

  const scoped = results.filter((r) => {
    if (filter.editionId === undefined) return true;
    return rowsByEvent.get(String(r.eventId))?.editionId === filter.editionId;
  });
  const selected = scoped.filter((r) => filter.status === undefined || r.status === filter.status);
  const ordered = [...selected].sort((a, b) => b.ageDays - a.ageDays);
  const limit = filter.limit ?? 80;

  return {
    canRead: can(ctx, "ledger.read"),
    summary: summariseReconciliation(scoped),
    rows: ordered.slice(0, limit).map((result) => {
      const row = rowsByEvent.get(String(result.eventId));
      return {
        result,
        kindLabel: row?.kindLabel ?? "—",
        editionLabel: row?.editionLabel ?? "—",
        occurredAt: row?.occurredAt ?? "",
      };
    }),
    shown: Math.min(ordered.length, limit),
    matching: ordered.length,
    editions: labels.options,
  };
}

/* ------------------------------------------- /ledger/events/[eventId] */

export interface EventDetailData {
  readonly event: LedgerEvent;
  readonly editionLabel: string;
  readonly reconciliation: ReconciliationResult | null;
  readonly journal: JournalView | null;
  readonly quoted: QuotedSale | null;
  readonly waterfall: WaterfallAmounts | null;
  readonly attribution: readonly AttributionLine[];
  /** Null when the reported row behind the event is not retained in storage. */
  readonly sourceRowAvailable: boolean;
  readonly reversedSale: LedgerEvent | null;
}

export async function loadEvent(
  ctx: AuthContext,
  eventId: LedgerEventId,
): Promise<EventDetailData | null> {
  const repos = ledgerRepositories(ctx);
  const event = await repos.ledger.getEvent(ctx, eventId);
  if (event === null) return null;

  const [journals, results, labels] = await Promise.all([
    repos.ledger.listJournals(ctx, { editionId: event.editionId }),
    repos.ledger.listReconciliation(ctx, { editionId: event.editionId }),
    editionLabels(repos, ctx),
  ]);

  const entry = journals.find((j) => String(j.sourceEventId) === String(event.id)) ?? null;
  const result = results.find((r) => String(r.eventId) === String(event.id)) ?? null;

  const sourceRow = demoSourceRow(String(event.id));
  const quoted = sourceRow === null ? null : quoteReportedSale(sourceRow);

  const reversedSale =
    event.kind === "refund_reported" || event.kind === "chargeback_reported"
      ? await repos.ledger.getEvent(ctx, event.reversesEventId)
      : null;

  return {
    event,
    editionLabel: labels.map.get(String(event.editionId)) ?? String(event.editionId),
    reconciliation: result,
    journal: entry === null ? null : journalView(entry, event.kind),
    quoted,
    waterfall: quoted === null ? null : waterfallOf(quoted),
    attribution: attributeVariance(event, quoted),
    sourceRowAvailable: sourceRow !== null,
    reversedSale,
  };
}

/* -------------------------------------------------------- /ledger/import */

export async function loadExistingEvents(ctx: AuthContext): Promise<readonly LedgerEvent[]> {
  const repos = ledgerRepositories(ctx);
  return repos.ledger.listEvents(ctx);
}
