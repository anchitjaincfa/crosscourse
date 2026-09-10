/**
 * READ-ONLY DEMO MODE.
 *
 * Composed when `isDatabaseConfigured()` is false. Reads are served from the
 * injected corpus — the same rows the seeder would have written — and EVERY
 * write returns `refused("READ_ONLY_DEMO")`.
 *
 * The refusal is the point. A demo that silently accepts a write and drops it
 * teaches the operator that the button worked. This one says, in the reason
 * registry's own words: "No database is configured, so this deployment is in
 * read-only demo mode. The write was refused, not dropped."
 */
import type { AuthContext, Repositories } from "@/contracts";
import { getCorpusProvider, type CorpusProvider } from "../../corpus-provider";
import {
  buildComplianceSignoffRepository,
  type ComplianceSignoffRepository,
} from "../core/compliance-signoffs";
import { buildRepositories } from "../core/factory";
import { rowsFromCorpus } from "../core/rows";
import { createMemoryTransport } from "./memory-transport";

export function createReadOnlyRepositories(
  ctx: AuthContext,
  corpus: CorpusProvider = getCorpusProvider(),
): Repositories {
  return buildRepositories({
    ctx,
    transport: createMemoryTransport(rowsFromCorpus(corpus)),
    writable: false,
  });
}

/**
 * The read-only sign-off reader. Same corpus, same scoping rules, same shape as
 * the Supabase one — see `../core/compliance-signoffs` for why the rows come
 * from the corpus provider rather than a table in both modes.
 */
export function createReadOnlyComplianceSignoffs(
  ctx: AuthContext,
  corpus: CorpusProvider = getCorpusProvider(),
  repos: Repositories = createReadOnlyRepositories(ctx, corpus),
): ComplianceSignoffRepository {
  return buildComplianceSignoffRepository({ ctx, repos, corpus });
}

export { createMemoryTransport } from "./memory-transport";
export type { MemoryTransport } from "./memory-transport";
