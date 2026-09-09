/**
 * PostgREST transport.
 *
 * This is the ONLY place in the product that builds a database query, and it is
 * not exported from `src/server/repositories/index.ts` — repositories can only
 * reach it through `ScopedTransport`, which always attaches the tenant and
 * audience predicates. Making the raw builder unreachable is what stops the
 * next person adding an unscoped read.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  Filter, InsertRequest, InsertResult, Row, SelectQuery, Transport, UpdateRequest, UpsertRequest,
} from "../core/transport";

type Builder = {
  eq(column: string, value: unknown): Builder;
  in(column: string, values: readonly unknown[]): Builder;
  contains(column: string, value: unknown): Builder;
  order(column: string, options: { ascending: boolean }): Builder;
  limit(n: number): Builder;
  select(columns?: string): Builder;
};

function applyFilters(builder: Builder, filters: readonly Filter[]): Builder {
  let next = builder;
  for (const filter of filters) {
    if (filter.op === "in") {
      next = next.in(filter.column, Array.isArray(filter.value) ? filter.value : [filter.value]);
    } else if (filter.op === "contains") {
      // text[] membership: `party_ids @> ARRAY['pty_x']`
      next = next.contains(filter.column, [filter.value]);
    } else {
      next = next.eq(filter.column, filter.value);
    }
  }
  return next;
}

async function run(builder: Builder, what: string): Promise<readonly Row[]> {
  const { data, error } = await (builder as unknown as Promise<{
    data: unknown; error: { message: string } | null;
  }>);
  if (error) throw new Error(`${what} failed: ${error.message}`);
  return Array.isArray(data) ? (data as Row[]) : [];
}

export function createSupabaseTransport(client: SupabaseClient): Transport {
  const table = (name: string): Builder =>
    client.from(name) as unknown as Builder;

  return {
    async select(query: SelectQuery) {
      let builder = table(query.table).select("*");
      builder = applyFilters(builder, query.filters);
      if (query.order) builder = builder.order(query.order.column, { ascending: query.order.ascending });
      if (query.limit !== undefined) builder = builder.limit(query.limit);
      return run(builder, `select ${query.table}`);
    },

    /**
     * `ignoreDuplicates` is what makes a re-import insert zero rows: a row whose
     * six-part transaction key already exists is skipped, NOT overwritten. The
     * stored record stays authoritative.
     */
    async insertIgnoringConflicts(request: InsertRequest): Promise<InsertResult> {
      const onConflict = request.conflictColumns?.join(",");
      const builder = onConflict
        ? (table(request.table) as unknown as {
            upsert(rows: readonly Row[], options: { onConflict: string; ignoreDuplicates: boolean }): Builder;
          }).upsert(request.rows, { onConflict, ignoreDuplicates: true }).select("*")
        : (table(request.table) as unknown as {
            insert(rows: readonly Row[]): Builder;
          }).insert(request.rows).select("*");
      const inserted = await run(builder, `insert ${request.table}`);
      return { inserted: inserted.length, duplicates: request.rows.length - inserted.length };
    },

    async upsert(request: UpsertRequest) {
      const builder = (table(request.table) as unknown as {
        upsert(rows: readonly Row[], options: { onConflict: string }): Builder;
      }).upsert(request.rows, { onConflict: request.conflictColumns.join(",") }).select("*");
      await run(builder, `upsert ${request.table}`);
    },

    async update(request: UpdateRequest) {
      let builder = (table(request.table) as unknown as {
        update(patch: Row): Builder;
      }).update(request.patch);
      builder = applyFilters(builder, request.filters);
      const rows = await run(builder.select("*"), `update ${request.table}`);
      return rows.length;
    },
  };
}
