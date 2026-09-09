/**
 * In-memory transport.
 *
 * Serves the SAME row shapes the database stores, so the read-only demo and the
 * live deployment run identical repository code. It also gives CI a transport
 * with no network, which is how the authorization matrix and the idempotency
 * test run with no database available.
 *
 * It is a transport, not a repository: it applies filters, and it knows nothing
 * about tenants or roles. Scoping stays where it belongs, in ScopedTransport.
 */
import type {
  Filter, InsertRequest, InsertResult, Row, SelectQuery, Transport, UpdateRequest, UpsertRequest,
} from "../core/transport";

export interface MemoryTransport extends Transport {
  /** Every query this transport was asked for. The authorization test reads this. */
  readonly queries: readonly SelectQuery[];
  rows(table: string): readonly Row[];
  clearQueries(): void;
}

function matches(row: Row, filter: Filter): boolean {
  const value = row[filter.column];
  if (filter.op === "eq") return value === filter.value;
  if (filter.op === "in") {
    const list = Array.isArray(filter.value) ? filter.value : [filter.value];
    return typeof value === "string" && list.includes(value);
  }
  // contains: the row column is a text[] and must include the scalar.
  if (!Array.isArray(value)) return false;
  return value.includes(filter.value);
}

const keyOf = (row: Row, columns: readonly string[]): string =>
  columns.map((c) => String(row[c])).join(" ");

export function createMemoryTransport(
  seed: Readonly<Record<string, readonly Row[]>> = {},
): MemoryTransport {
  const tables = new Map<string, Row[]>();
  for (const [name, rows] of Object.entries(seed)) tables.set(name, rows.map((r) => ({ ...r })));
  const queries: SelectQuery[] = [];

  const tableOf = (name: string): Row[] => {
    const existing = tables.get(name);
    if (existing) return existing;
    const created: Row[] = [];
    tables.set(name, created);
    return created;
  };

  return {
    queries,
    rows: (table) => tableOf(table).map((r) => ({ ...r })),
    clearQueries: () => {
      queries.length = 0;
    },

    async select(query: SelectQuery) {
      queries.push(query);
      let rows = tableOf(query.table).filter((row) => query.filters.every((f) => matches(row, f)));
      if (query.order) {
        const column = query.order.column;
        const ascending = query.order.ascending;
        rows = [...rows].sort((a, b) => {
          const x = String(a[column] ?? "");
          const y = String(b[column] ?? "");
          return ascending ? x.localeCompare(y) : y.localeCompare(x);
        });
      }
      if (query.limit !== undefined) rows = rows.slice(0, query.limit);
      return rows.map((r) => ({ ...r }));
    },

    async insertIgnoringConflicts(request: InsertRequest): Promise<InsertResult> {
      const rows = tableOf(request.table);
      const columns = request.conflictColumns;
      if (!columns || columns.length === 0) {
        rows.push(...request.rows.map((r) => ({ ...r })));
        return { inserted: request.rows.length, duplicates: 0 };
      }
      const seen = new Set(rows.map((r) => keyOf(r, columns)));
      let inserted = 0;
      let duplicates = 0;
      for (const row of request.rows) {
        const key = keyOf(row, columns);
        if (seen.has(key)) {
          duplicates += 1;
          continue;
        }
        seen.add(key);
        rows.push({ ...row });
        inserted += 1;
      }
      return { inserted, duplicates };
    },

    async upsert(request: UpsertRequest) {
      const rows = tableOf(request.table);
      for (const row of request.rows) {
        const key = keyOf(row, request.conflictColumns);
        const index = rows.findIndex((r) => keyOf(r, request.conflictColumns) === key);
        if (index >= 0) rows[index] = { ...row };
        else rows.push({ ...row });
      }
    },

    async update(request: UpdateRequest) {
      const rows = tableOf(request.table);
      let touched = 0;
      for (let i = 0; i < rows.length; i += 1) {
        const row = rows[i];
        if (!row) continue;
        if (!request.filters.every((f) => matches(row, f))) continue;
        rows[i] = { ...row, ...request.patch };
        touched += 1;
      }
      return touched;
    },
  };
}
