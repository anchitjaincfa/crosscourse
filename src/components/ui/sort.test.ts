import { describe, expect, it } from "vitest";
import { ariaSort, compareSortValues, directionalCompare, nextSortState, sortRows } from "./sort";

describe("compareSortValues", () => {
  it("orders numbers and strings", () => {
    expect(compareSortValues(1, 2)).toBeLessThan(0);
    expect(compareSortValues(2, 1)).toBeGreaterThan(0);
    expect(compareSortValues(2, 2)).toBe(0);
    expect(compareSortValues("a", "b")).toBeLessThan(0);
  });

  it("compares bigints without precision loss", () => {
    const a = 9_007_199_254_740_993n;
    const b = 9_007_199_254_740_992n;
    expect(compareSortValues(a, b)).toBeGreaterThan(0);
  });

  it("sorts blanks last in both directions", () => {
    expect(compareSortValues(null, 5)).toBeGreaterThan(0);
    expect(compareSortValues(undefined, 5)).toBeGreaterThan(0);
    expect(compareSortValues("", "a")).toBeGreaterThan(0);
    expect(compareSortValues(Number.NaN, 0)).toBeGreaterThan(0);
    expect(directionalCompare(null, 5, "desc")).toBeGreaterThan(0);
    expect(directionalCompare(5, null, "desc")).toBeLessThan(0);
  });

  it("treats two blanks as equal", () => {
    expect(compareSortValues(null, undefined)).toBe(0);
  });

  it("compares mixed strings numerically", () => {
    expect(compareSortValues("item 2", "item 10")).toBeLessThan(0);
  });

  it("orders booleans false before true", () => {
    expect(compareSortValues(false, true)).toBeLessThan(0);
  });
});

describe("sortRows", () => {
  const rows = [
    { id: "a", v: 3 as number | null },
    { id: "b", v: null },
    { id: "c", v: 1 },
    { id: "d", v: 3 },
  ];

  it("is stable for equal values", () => {
    const asc = sortRows(rows, (r) => r.v, "asc").map((r) => r.id);
    expect(asc).toEqual(["c", "a", "d", "b"]);
  });

  it("keeps blanks last when descending", () => {
    const desc = sortRows(rows, (r) => r.v, "desc").map((r) => r.id);
    expect(desc).toEqual(["a", "d", "c", "b"]);
  });

  it("never mutates the input", () => {
    const before = rows.map((r) => r.id);
    sortRows(rows, (r) => r.v, "desc");
    expect(rows.map((r) => r.id)).toEqual(before);
  });

  it("handles an empty set", () => {
    expect(sortRows([], () => 0, "asc")).toEqual([]);
  });
});

describe("nextSortState", () => {
  it("starts ascending on a new column", () => {
    expect(nextSortState(null, "p50")).toEqual({ key: "p50", direction: "asc" });
    expect(nextSortState({ key: "title", direction: "desc" }, "p50")).toEqual({
      key: "p50",
      direction: "asc",
    });
  });

  it("reverses on the same column and never clears", () => {
    const once = nextSortState({ key: "p50", direction: "asc" }, "p50");
    expect(once).toEqual({ key: "p50", direction: "desc" });
    expect(nextSortState(once, "p50")).toEqual({ key: "p50", direction: "asc" });
  });
});

describe("ariaSort", () => {
  it("reports the active column only", () => {
    expect(ariaSort(null, "p50")).toBe("none");
    expect(ariaSort({ key: "title", direction: "asc" }, "p50")).toBe("none");
    expect(ariaSort({ key: "p50", direction: "asc" }, "p50")).toBe("ascending");
    expect(ariaSort({ key: "p50", direction: "desc" }, "p50")).toBe("descending");
  });
});
