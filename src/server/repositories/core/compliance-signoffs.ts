/**
 * COMPLIANCE SIGN-OFFS — the scoped read that used to be a `@/corpus` import.
 *
 * Two Wave-2 surfaces each reached into `@/corpus` for `COMPLIANCE_SIGNOFFS`
 * because `RightsRepository` exposes declarations, clearances and voice consent
 * only. Both filtered "correctly" in their own way, which is exactly how two
 * screens end up disagreeing about who signed. There is one reader now.
 *
 * WHY IT IS NOT A TRANSPORT QUERY. `src/server/db/schema.sql` has no
 * `compliance_signoffs` table and the seeder writes none, so a PostgREST select
 * would 404 in database mode. The rows therefore come from the injected
 * `CorpusProvider` — the same place the read-only transport's rows come from —
 * in BOTH modes, so the two modes cannot disagree either. When the table lands,
 * only this file changes.
 *
 * WHERE THE AUTHORIZATION COMES FROM. Not from this filter. The reader asks
 * `EditionRepository.get` for the edition first; that call goes through
 * `ScopedTransport`, which applies `tenant_id` and, for a party-scoped role,
 * the `edition_parties` join. An edition this caller may not reach comes back
 * null and this reader returns an empty list. The tenant predicate below is a
 * belt-and-braces second check on the row itself, not the only one.
 */
import type { AuthContext, ComplianceSignoff, EditionId, Repositories } from "@/contracts";
import { canAny } from "../../auth/capabilities";
import type { CorpusProvider } from "../../corpus-provider";

/**
 * The scoped sign-off read.
 *
 * NOT part of `src/contracts/repositories.ts`, which is frozen. See the report
 * note: this belongs on `RightsRepository` in the next contracts revision.
 */
export interface ComplianceSignoffRepository {
  /** Sign-offs recorded for one edition, or `[]` when the caller cannot reach it. */
  listComplianceSignoffs(
    ctx: AuthContext,
    editionId: EditionId,
  ): Promise<readonly ComplianceSignoff[]>;
  /**
   * The same read for several editions at once, so a list surface does not make
   * one repository round-trip per row. Every id is still resolved through
   * `editions.get`; nothing is trusted because it appeared in the argument.
   */
  listComplianceSignoffsFor(
    ctx: AuthContext,
    editionIds: readonly EditionId[],
  ): Promise<readonly ComplianceSignoff[]>;
}

export interface ComplianceSignoffOptions {
  readonly ctx: AuthContext;
  /** Used ONLY for its `editions.get`: that call is the authorization. */
  readonly repos: Repositories;
  readonly corpus: CorpusProvider;
}

export function buildComplianceSignoffRepository(
  options: ComplianceSignoffOptions,
): ComplianceSignoffRepository {
  const { ctx, repos, corpus } = options;

  const rowsFor = (editionId: string): readonly ComplianceSignoff[] =>
    corpus.complianceSignoffs.filter(
      (s) => String(s.tenantId) === String(ctx.tenantId) && String(s.editionId) === editionId,
    );

  const reader: ComplianceSignoffRepository = {
    async listComplianceSignoffs(_ctx, editionId) {
      if (!canAny(ctx, ["rights.read", "production.read"])) return [];
      const edition = await repos.editions.get(ctx, editionId);
      if (edition === null) return [];
      return rowsFor(String(edition.id));
    },
    async listComplianceSignoffsFor(_ctx, editionIds) {
      if (!canAny(ctx, ["rights.read", "production.read"])) return [];
      const out: ComplianceSignoff[] = [];
      for (const id of editionIds) {
        out.push(...(await reader.listComplianceSignoffs(ctx, id)));
      }
      return out;
    },
  };
  return reader;
}
