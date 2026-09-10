/** The real, writable repository set. */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AuthContext, Repositories } from "@/contracts";
import { getCorpusProvider, type CorpusProvider } from "../../corpus-provider";
import {
  buildComplianceSignoffRepository,
  type ComplianceSignoffRepository,
} from "../core/compliance-signoffs";
import { buildRepositories } from "../core/factory";
import type { SettlementValidator } from "../../reconciliation-provider";
import { createSupabaseTransport } from "./transport";

export function createSupabaseRepositories(
  ctx: AuthContext,
  client: SupabaseClient,
  validator?: SettlementValidator,
): Repositories {
  return buildRepositories({
    ctx,
    transport: createSupabaseTransport(client),
    writable: true,
    validator,
  });
}

/**
 * The writable-mode sign-off reader. Authorization is the `editions.get` inside
 * it, which goes through the same `ScopedTransport` as every other read; the
 * rows themselves come from the injected corpus because no
 * `compliance_signoffs` table exists yet (see `../core/compliance-signoffs`).
 */
export function createSupabaseComplianceSignoffs(
  ctx: AuthContext,
  client: SupabaseClient,
  corpus: CorpusProvider = getCorpusProvider(),
  repos: Repositories = createSupabaseRepositories(ctx, client),
): ComplianceSignoffRepository {
  return buildComplianceSignoffRepository({ ctx, repos, corpus });
}
