/**
 * `repositories(ctx)` — the whole storage surface, composed once per request.
 *
 * `writable` is not a preference; it is `isDatabaseConfigured()`. There is no
 * third mode and no silent fallback: with credentials you get the Supabase set,
 * without them you get the read-only set that refuses every write out loud.
 *
 * The raw transports are deliberately NOT re-exported here. The only way to
 * reach storage from outside this folder is through a `Repositories` object,
 * every method of which is tenant- and audience-scoped.
 */
import type { AuthContext, Repositories } from "@/contracts";
import { getDatabaseClient, isDatabaseConfigured } from "../db/client";
import { getCorpusProvider, type CorpusProvider } from "../corpus-provider";
import type { ComplianceSignoffRepository } from "./core/compliance-signoffs";
import { createSupabaseComplianceSignoffs, createSupabaseRepositories } from "./supabase";
import { createReadOnlyComplianceSignoffs, createReadOnlyRepositories } from "./readonly";

export function repositories(ctx: AuthContext): Repositories {
  const client = isDatabaseConfigured() ? getDatabaseClient() : null;
  if (!client) return createReadOnlyRepositories(ctx);
  return createSupabaseRepositories(ctx, client);
}

/**
 * `complianceSignoffs(ctx)` — the scoped read for named-reviewer sign-offs.
 *
 * A SEPARATE OBJECT, NOT A NEW FIELD ON `Repositories`. `src/contracts` is
 * frozen, so widening `RightsRepository` is not available; this is the same
 * mode split as `repositories(ctx)` and the same scoping, exposed alongside it
 * until a contracts revision folds it in.
 *
 * `options.repos` lets a caller that already built a `Repositories` reuse it
 * (the composition layers pass their own read-only set), and `options.corpus`
 * supplies the rows when no provider has been injected globally.
 */
export function complianceSignoffs(
  ctx: AuthContext,
  options: {
    readonly repos?: Repositories;
    readonly corpus?: CorpusProvider;
  } = {},
): ComplianceSignoffRepository {
  const corpus = options.corpus ?? getCorpusProvider();
  const client = isDatabaseConfigured() ? getDatabaseClient() : null;
  if (client) {
    return createSupabaseComplianceSignoffs(
      ctx,
      client,
      corpus,
      options.repos ?? createSupabaseRepositories(ctx, client),
    );
  }
  return createReadOnlyComplianceSignoffs(
    ctx,
    corpus,
    options.repos ?? createReadOnlyRepositories(ctx, corpus),
  );
}

/** True when writes will be accepted. This is what the demo banner reads. */
export const storageIsWritable = (): boolean => isDatabaseConfigured();

export { createReadOnlyComplianceSignoffs, createReadOnlyRepositories } from "./readonly";
export { createSupabaseComplianceSignoffs, createSupabaseRepositories } from "./supabase";
export { buildComplianceSignoffRepository } from "./core/compliance-signoffs";
export type { ComplianceSignoffRepository } from "./core/compliance-signoffs";
export { buildRepositories } from "./core/factory";
export type { RepositoryOptions } from "./core/factory";
export * from "./core/journal-balance";
export * from "./core/payout-state";
export { TABLES } from "./core/rows";
