/**
 * DataTable sort logic, extracted as pure functions.
 *
 * Decision supported: an operator ranking editions by P50 contribution must get
 * the same order every time, with missing values parked at the bottom rather
 * than masquerading as zero. Sorting a column is a reading aid; it never
 * changes a ranking key.
 */

export type SortDirection = "asc" | "desc";
export type SortValue = string | number | bigint | boolean | null | undefined;

export interface SortState {
  readonly key: string;
  readonly direction: SortDirection;
}

const isBlank = (v: SortValue): boolean =>
  v === null || v === undefined || (typeof v === "number" && !Number.isFinite(v)) || v === "";

/**
 * Ascending comparator. Blanks always sort LAST, in both directions, so a row
 * with no value never wins a "best" sort by accident.
 */
export function compareSortValues(a: SortValue, b: SortValue): number {
  const aBlank = isBlank(a);
  const bBlank = isBlank(b);
  if (aBlank && bBlank) return 0;
  if (aBlank) return 1;
  if (bBlank) return -1;

  if (typeof a === "bigint" || typeof b === "bigint") {
    const x = typeof a === "bigint" ? a : BigInt(Math.round(Number(a)));
    const y = typeof b === "bigint" ? b : BigInt(Math.round(Number(b)));
    return x < y ? -1 : x > y ? 1 : 0;
  }
  if (typeof a === "number" && typeof b === "number") {
    return a < b ? -1 : a > b ? 1 : 0;
  }
  if (typeof a === "boolean" || typeof b === "boolean") {
    const x = a === true ? 1 : 0;
    const y = b === true ? 1 : 0;
    return x - y;
  }
  return String(a).localeCompare(String(b), "en", { numeric: true, sensitivity: "base" });
}

/** Applies direction to the ascending comparator. Blanks stay last either way. */
export function directionalCompare(a: SortValue, b: SortValue, direction: SortDirection): number {
  const aBlank = isBlank(a);
  const bBlank = isBlank(b);
  if (aBlank || bBlank) return compareSortValues(a, b);
  const asc = compareSortValues(a, b);
  return direction === "asc" ? asc : -asc;
}

/** Stable sort. Returns a new array; the input is never mutated. */
export function sortRows<Row>(
  rows: readonly Row[],
  getValue: (row: Row) => SortValue,
  direction: SortDirection,
): readonly Row[] {
  return rows
    .map((row, index) => ({ row, index, value: getValue(row) }))
    .sort((x, y) => {
      const c = directionalCompare(x.value, y.value, direction);
      return c !== 0 ? c : x.index - y.index;
    })
    .map((entry) => entry.row);
}

/**
 * Header click transition. First click on a new column sorts ascending; a
 * second click on the same column reverses. Sorting is never cleared by a
 * third click — an operator losing their order mid-scan is worse than a
 * redundant click.
 */
export function nextSortState(current: SortState | null, key: string): SortState {
  if (current !== null && current.key === key) {
    return { key, direction: current.direction === "asc" ? "desc" : "asc" };
  }
  return { key, direction: "asc" };
}

/** Accessible `aria-sort` value for a header cell. */
export function ariaSort(current: SortState | null, key: string): "ascending" | "descending" | "none" {
  if (current === null || current.key !== key) return "none";
  return current.direction === "asc" ? "ascending" : "descending";
}
