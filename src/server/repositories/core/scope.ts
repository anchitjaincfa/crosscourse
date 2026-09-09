/**
 * TENANCY AND AUDIENCE, IN ONE PLACE.
 *
 * `ScopedTransport` is the ONLY way a repository reaches storage. It is
 * impossible to ask it for a query without declaring how the table is
 * party-scoped, and its default is DENY:
 *
 *   - every query gains `tenant_id = ctx.tenantId`, unconditionally;
 *   - for `rights_holder` and `partner`, every query ALSO gains a party
 *     predicate — a direct column, a `text[]` membership test, or an
 *     `edition_id in (...)` derived from `edition_parties`;
 *   - a table that declares none of those three is UNREADABLE by a party-scoped
 *     role. It returns zero rows. It does not return everything.
 *
 * The failure this prevents is specific and has happened in this codebase's
 * lineage: someone adds a repository method, forgets the party filter, and the
 * portal serves another party's statements. Here, forgetting the party filter
 * means declaring no scope, and declaring no scope means no rows.
 */
import type { AuthContext } from "@/contracts";
import { audienceScope } from "@/contracts";
import type { Filter, InsertResult, Row, Transport, UpdateRequest } from "./transport";
import { eq } from "./transport";

export const EDITION_PARTIES_TABLE = "edition_parties";

/** How a table is party-scoped. At least one of the three must be present. */
export interface ScopeSpec {
  readonly table: string;
  /** A plain column holding the owning party id (e.g. `statements.party_id`). */
  readonly partyColumn?: string;
  /** A `text[]` column listing every party named by the row (e.g. `ledger_events.party_ids`). */
  readonly partyArrayColumn?: string;
  /** A column holding an edition id; membership is resolved through `edition_parties`. */
  readonly editionColumn?: string;
  /** True only for `edition_parties` itself, which IS the party table. */
  readonly isPartyJoinTable?: boolean;
  /**
   * REFERENCE DATA: tenant-scoped, readable by every role in the tenant.
   *
   * This is the one declared exception to party scoping, and it is deliberately
   * narrow: it may only be set on tables describing the WORLD (the course
   * catalogue, its embedded source assets, and locale markets). It must never
   * be set on a table carrying a counterparty's money, rights, statements or
   * ledger — those are what the party predicate exists for. The authorization
   * test asserts the set of tables that use it, so widening it fails CI.
   */
  readonly reference?: true;
}

export interface SelectSpec extends ScopeSpec {
  readonly filters?: readonly Filter[];
  readonly order?: { readonly column: string; readonly ascending: boolean };
  readonly limit?: number;
}

/** Sentinel returned when a party-scoped role can reach no rows at all. */
const NOTHING: readonly Row[] = Object.freeze([]);

export class ScopedTransport {
  private editionIds: readonly string[] | null = null;

  constructor(
    private readonly transport: Transport,
    readonly ctx: AuthContext,
  ) {
    // Throws if a party-scoped role arrives without a partyId. An unscoped
    // identity must never reach storage at all.
    audienceScope(ctx);
  }

  get seesAllParties(): boolean {
    return this.ctx.role === "operator";
  }

  private get partyId(): string | null {
    return this.ctx.partyId ?? null;
  }

  /** Editions this party may reach, via `edition_parties`. Resolved once per request. */
  private async allowedEditionIds(): Promise<readonly string[]> {
    if (this.editionIds !== null) return this.editionIds;
    const party = this.partyId;
    if (party === null) {
      this.editionIds = [];
      return this.editionIds;
    }
    const rows = await this.transport.select({
      table: EDITION_PARTIES_TABLE,
      filters: [eq("tenant_id", this.ctx.tenantId), eq("party_id", party)],
    });
    const ids = new Set<string>();
    for (const row of rows) {
      const value = row["edition_id"];
      if (typeof value === "string") ids.add(value);
    }
    this.editionIds = [...ids];
    return this.editionIds;
  }

  /**
   * Builds the mandatory predicates for a table. Returns null when the caller
   * can reach nothing — the caller must then return an empty result WITHOUT
   * querying, so an unscoped query is never even constructed.
   */
  private async scopeFilters(spec: ScopeSpec): Promise<readonly Filter[] | null> {
    const filters: Filter[] = [eq("tenant_id", this.ctx.tenantId)];
    if (this.seesAllParties) return filters;
    if (spec.reference) return filters;

    const party = this.partyId;
    if (party === null) return null;

    if (spec.isPartyJoinTable || spec.partyColumn) {
      filters.push(eq(spec.partyColumn ?? "party_id", party));
      return filters;
    }
    if (spec.partyArrayColumn) {
      filters.push({ column: spec.partyArrayColumn, op: "contains", value: party });
      return filters;
    }
    if (spec.editionColumn) {
      const ids = await this.allowedEditionIds();
      if (ids.length === 0) return null;
      filters.push({ column: spec.editionColumn, op: "in", value: ids });
      return filters;
    }
    // DEFAULT DENY. The table declares no party dimension, so a party-scoped
    // role cannot read it. Returning every row here would be the bug.
    return null;
  }

  async select(spec: SelectSpec): Promise<readonly Row[]> {
    const scope = await this.scopeFilters(spec);
    if (scope === null) return NOTHING;
    return this.transport.select({
      table: spec.table,
      filters: [...scope, ...(spec.filters ?? [])],
      order: spec.order,
      limit: spec.limit,
    });
  }

  /** Convenience: the single row matching `id`, already scoped. */
  async selectOne(spec: SelectSpec & { readonly idColumn?: string; readonly id: string }): Promise<Row | null> {
    const { id, idColumn, ...rest } = spec;
    const rows = await this.select({
      ...rest,
      filters: [...(rest.filters ?? []), eq(idColumn ?? "id", id)],
      limit: 1,
    });
    return rows[0] ?? null;
  }

  /**
   * Writes are stamped with the caller's tenant, never with a tenant the caller
   * supplied. A payload claiming another tenant cannot cross the boundary.
   */
  private stamp(rows: readonly Row[]): readonly Row[] {
    return rows.map((row) => ({ ...row, tenant_id: this.ctx.tenantId }));
  }

  async insertIgnoringConflicts(
    table: string,
    rows: readonly Row[],
    conflictColumns?: readonly string[],
  ): Promise<InsertResult> {
    if (rows.length === 0) return { inserted: 0, duplicates: 0 };
    return this.transport.insertIgnoringConflicts({
      table,
      rows: this.stamp(rows),
      conflictColumns,
    });
  }

  async upsert(table: string, rows: readonly Row[], conflictColumns: readonly string[]): Promise<void> {
    if (rows.length === 0) return;
    await this.transport.upsert({ table, rows: this.stamp(rows), conflictColumns });
  }

  /** Scoped update. Same default-deny: no reachable scope means no rows touched. */
  async update(spec: ScopeSpec & { readonly filters: readonly Filter[]; readonly patch: Row }): Promise<number> {
    const scope = await this.scopeFilters(spec);
    if (scope === null) return 0;
    const request: UpdateRequest = {
      table: spec.table,
      filters: [...scope, ...spec.filters],
      patch: spec.patch,
    };
    return this.transport.update(request);
  }
}
