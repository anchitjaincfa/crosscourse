/**
 * Idempotent seeding, from the INJECTED corpus provider into the database.
 *
 * This module never imports `@/corpus`. It takes a `CorpusProvider` (see
 * ./corpus-provider), which integration supplies. That is what lets the storage
 * layer be built and tested on a branch where `src/corpus` does not yet exist.
 *
 * Idempotence is by upsert on each table's natural key, so running the seeder
 * twice leaves the database in the same state as running it once. The one
 * exception is `ledger_event_keys`, which is inserted with conflicts IGNORED —
 * an imported transaction key is authoritative and must never be overwritten by
 * a re-run.
 *
 * Frozen forecast snapshots are inserted ONLY when absent. Migration 0002 makes
 * a snapshot immutable after insert, so a re-seed that tried to overwrite one
 * would be rejected by the database; the seeder skips them instead of failing.
 */
import type { CorpusProvider } from "./corpus-provider";
import { getDatabaseClient } from "./db/client";
import { createSupabaseTransport } from "./repositories/supabase/transport";
import { TABLES, TRANSACTION_KEY_COLUMNS, rowsFromCorpus } from "./repositories/core/rows";
import type { Row, Transport } from "./repositories/core/transport";
import { eq } from "./repositories/core/transport";

/** Natural key per table: what "the same row" means when re-seeding. */
const CONFLICT_KEYS: Readonly<Record<string, readonly string[]>> = {
  [TABLES.tenants]: ["id"],
  [TABLES.users]: ["id"],
  [TABLES.courses]: ["id"],
  [TABLES.sourceAssets]: ["id"],
  [TABLES.markets]: ["tenant_id", "locale"],
  [TABLES.opportunities]: ["id"],
  [TABLES.editions]: ["id"],
  [TABLES.editionParties]: ["tenant_id", "edition_id", "party_id", "party_role"],
  [TABLES.pipelineStages]: ["id"],
  [TABLES.rightsDeclarations]: ["id"],
  [TABLES.assetClearances]: ["id"],
  [TABLES.voiceConsents]: ["id"],
  [TABLES.offerOwnership]: ["tenant_id", "edition_id"],
  [TABLES.partners]: ["id"],
  [TABLES.reviewers]: ["id"],
  [TABLES.assumptionSets]: ["id"],
  [TABLES.experiments]: ["id"],
  [TABLES.ledgerEvents]: ["id"],
  [TABLES.journalEntries]: ["id"],
  [TABLES.journalPostings]: ["id"],
  [TABLES.reconciliation]: ["tenant_id", "event_id"],
  [TABLES.statements]: ["id"],
  [TABLES.statementLines]: ["id"],
  [TABLES.auditEntries]: ["id"],
};

/**
 * Insertion order. Parents before children, so a partial failure never leaves a
 * child row pointing at a parent that is not there yet.
 */
const ORDER: readonly string[] = [
  TABLES.tenants, TABLES.users,
  TABLES.courses, TABLES.sourceAssets, TABLES.markets,
  TABLES.opportunities, TABLES.editions, TABLES.editionParties,
  TABLES.pipelineStages,
  TABLES.rightsDeclarations, TABLES.assetClearances, TABLES.voiceConsents,
  TABLES.offerOwnership,
  TABLES.partners, TABLES.reviewers,
  TABLES.assumptionSets, TABLES.experiments,
  TABLES.ledgerEvents,
  TABLES.journalEntries, TABLES.journalPostings,
  TABLES.reconciliation,
  TABLES.statements, TABLES.statementLines,
  TABLES.auditEntries,
];

export interface SeedReport {
  readonly ok: boolean;
  readonly skippedBecause?: "NO_DATABASE";
  readonly corpusVersion: string;
  /** table -> rows written (upserted). */
  readonly written: Readonly<Record<string, number>>;
  readonly transactionKeysInserted: number;
  readonly transactionKeysAlreadyPresent: number;
  readonly snapshotsInserted: number;
  readonly snapshotsAlreadyFrozen: number;
}

export interface SeedOptions {
  readonly corpus: CorpusProvider;
  /** Injected for tests; defaults to the configured Supabase transport. */
  readonly transport?: Transport;
  /**
   * Injected for tests. Without this, a test asserting the no-database path
   * reads the ambient environment — so it passed in CI (no credentials) and
   * silently wrote to the LIVE database during a Vercel build, which is how
   * this seam was found.
   */
  readonly env?: Record<string, string | undefined>;
}

/**
 * Safe to run repeatedly. Returns a report rather than throwing when no
 * database is configured — seeding a read-only demo is a no-op, not an error.
 */
export async function seedDatabase(options: SeedOptions): Promise<SeedReport> {
  const transport = options.transport ?? defaultTransport(options.env);
  if (!transport) {
    return {
      ok: false,
      skippedBecause: "NO_DATABASE",
      corpusVersion: options.corpus.corpusVersion,
      written: {},
      transactionKeysInserted: 0,
      transactionKeysAlreadyPresent: 0,
      snapshotsInserted: 0,
      snapshotsAlreadyFrozen: 0,
    };
  }

  const tables = rowsFromCorpus(options.corpus);
  const written: Record<string, number> = {};

  for (const table of ORDER) {
    const rows = tables[table] ?? [];
    if (rows.length === 0) {
      written[table] = 0;
      continue;
    }
    const conflict = CONFLICT_KEYS[table] ?? ["id"];
    await transport.upsert({ table, rows, conflictColumns: conflict });
    written[table] = rows.length;
  }

  // Transaction keys: insert, never overwrite. This is the same idempotency
  // path an import takes, so seeding then importing the same file is a no-op.
  const keyRows = tables[TABLES.ledgerEventKeys] ?? [];
  const keyResult = keyRows.length > 0
    ? await transport.insertIgnoringConflicts({
        table: TABLES.ledgerEventKeys,
        rows: keyRows,
        conflictColumns: TRANSACTION_KEY_COLUMNS,
      })
    : { inserted: 0, duplicates: 0 };

  // Frozen snapshots: insert only what is absent. Never an update — a frozen
  // forecast that can be re-seeded is not frozen.
  const snapshotRows = tables[TABLES.forecastSnapshots] ?? [];
  const snapshots = await insertMissingSnapshots(transport, snapshotRows);

  return {
    ok: true,
    corpusVersion: options.corpus.corpusVersion,
    written,
    transactionKeysInserted: keyResult.inserted,
    transactionKeysAlreadyPresent: keyResult.duplicates,
    snapshotsInserted: snapshots.inserted,
    snapshotsAlreadyFrozen: snapshots.alreadyFrozen,
  };
}

async function insertMissingSnapshots(
  transport: Transport,
  rows: readonly Row[],
): Promise<{ inserted: number; alreadyFrozen: number }> {
  let inserted = 0;
  let alreadyFrozen = 0;
  for (const row of rows) {
    const id = row["id"];
    const tenantId = row["tenant_id"];
    if (typeof id !== "string" || typeof tenantId !== "string") continue;
    const existing = await transport.select({
      table: TABLES.forecastSnapshots,
      filters: [eq("tenant_id", tenantId), eq("id", id)],
      limit: 1,
    });
    if (existing.length > 0) {
      alreadyFrozen += 1;
      continue;
    }
    const result = await transport.insertIgnoringConflicts({
      table: TABLES.forecastSnapshots,
      rows: [row],
      conflictColumns: ["id"],
    });
    inserted += result.inserted;
    alreadyFrozen += result.duplicates;
  }
  return { inserted, alreadyFrozen };
}

function defaultTransport(env?: Record<string, string | undefined>): Transport | null {
  const client = env === undefined ? getDatabaseClient() : getDatabaseClient(env);
  return client ? createSupabaseTransport(client) : null;
}
