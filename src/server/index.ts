/**
 * The server layer's public surface.
 *
 * `src/app`, `src/components` and `src/composition` consume this. They never
 * reach a transport, a Supabase client or a raw query — the only way to storage
 * is a `Repositories` object whose every method is tenant- and audience-scoped.
 *
 * NOTE: `./auth/context` and `./auth/actions` import `next/headers` and are NOT
 * re-exported here, so this barrel stays importable from a plain Node context
 * (the seeder, tests). Import them directly where a request scope exists.
 */
export { isDatabaseConfigured, readDatabaseConfig, DEFAULT_SCHEMA } from "./db/client";
export { repositories, storageIsWritable } from "./repositories";
export * from "./repositories/core/journal-balance";
export * from "./repositories/core/payout-state";
export * from "./auth/identities";
export * from "./auth/session";
export * from "./auth/capabilities";
export * from "./corpus-provider";
export { FIXTURE_CORPUS, FIXTURE_IDS } from "./corpus-fixture";
/**
 * The corpus seam, closed. This is the one module that imports `@/corpus`;
 * everything else still goes through the injected `CorpusProvider`.
 */
export {
  bindCorpus,
  corpusIsBound,
  corpusRowCounts,
  corpusSaleFactsIndex,
  crosscourseCorpusProvider,
  realSettlementValidator,
  reconciliationTally,
  resetCorpusBinding,
  type CorpusRowCount,
} from "./corpus-binding";
export * from "./reconciliation-provider";
export { seedDatabase } from "./seed";
export type { SeedOptions, SeedReport } from "./seed";
