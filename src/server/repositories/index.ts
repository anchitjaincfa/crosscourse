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
import { createSupabaseRepositories } from "./supabase";
import { createReadOnlyRepositories } from "./readonly";

export function repositories(ctx: AuthContext): Repositories {
  const client = isDatabaseConfigured() ? getDatabaseClient() : null;
  if (!client) return createReadOnlyRepositories(ctx);
  return createSupabaseRepositories(ctx, client);
}

/** True when writes will be accepted. This is what the demo banner reads. */
export const storageIsWritable = (): boolean => isDatabaseConfigured();

export { createReadOnlyRepositories } from "./readonly";
export { createSupabaseRepositories } from "./supabase";
export { buildRepositories } from "./core/factory";
export type { RepositoryOptions } from "./core/factory";
export * from "./core/journal-balance";
export * from "./core/payout-state";
export { TABLES } from "./core/rows";
