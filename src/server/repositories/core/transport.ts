/**
 * The storage transport: the narrow shape both implementations speak.
 *
 * Repositories NEVER hold one of these directly — they hold a `ScopedTransport`
 * (see ./scope), which is the only thing that can build a query. That is what
 * makes "every query is tenant- and audience-filtered" a property of the code
 * rather than a rule everyone has to remember.
 *
 * Because the interface is this small, the whole authorization matrix can be
 * exercised in CI against a fake transport with no database anywhere.
 */

export type Row = Record<string, unknown>;

export type FilterOp = "eq" | "in" | "contains";

export interface Filter {
  readonly column: string;
  readonly op: FilterOp;
  /** `eq`: a scalar. `in`: a list. `contains`: one element of a text[] column. */
  readonly value: string | number | boolean | null | readonly string[];
}

export interface SelectQuery {
  readonly table: string;
  readonly filters: readonly Filter[];
  readonly order?: { readonly column: string; readonly ascending: boolean };
  readonly limit?: number;
}

export interface InsertRequest {
  readonly table: string;
  readonly rows: readonly Row[];
  /**
   * The unique key. A row whose key already exists is IGNORED, never updated —
   * this is what makes a re-import insert zero rows instead of overwriting an
   * authoritative record with a re-reported one.
   */
  readonly conflictColumns?: readonly string[];
}

export interface InsertResult {
  readonly inserted: number;
  readonly duplicates: number;
}

export interface UpsertRequest {
  readonly table: string;
  readonly rows: readonly Row[];
  readonly conflictColumns: readonly string[];
}

export interface UpdateRequest {
  readonly table: string;
  readonly filters: readonly Filter[];
  readonly patch: Row;
}

export interface Transport {
  select(query: SelectQuery): Promise<readonly Row[]>;
  /** Insert, ignoring rows that collide on `conflictColumns`. */
  insertIgnoringConflicts(request: InsertRequest): Promise<InsertResult>;
  /** Insert or replace on `conflictColumns`. */
  upsert(request: UpsertRequest): Promise<void>;
  /** Returns the number of rows matched. */
  update(request: UpdateRequest): Promise<number>;
}

export const eq = (column: string, value: string): Filter => ({ column, op: "eq", value });
export const inList = (column: string, value: readonly string[]): Filter => ({ column, op: "in", value });
export const contains = (column: string, value: string): Filter => ({ column, op: "contains", value });
