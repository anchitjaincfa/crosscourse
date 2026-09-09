"use client";

/**
 * The dense operational table.
 *
 * Decision supported: comparing many rows on a few numbers. Design rules that
 * are not negotiable here:
 *  - the header is sticky, because a scan of forty editions is worthless once
 *    you have lost the column names;
 *  - horizontal overflow scrolls INSIDE this container, never on the page body;
 *  - no zebra striping — hairline rules are enough and stripes fight with the
 *    status colours that actually carry meaning;
 *  - numeric columns are right-aligned with tabular figures so digits line up.
 *
 * Sorting is a reading aid and lives in client state. It never changes a
 * ranking key, and it never affects what the server returned.
 */
import { useMemo, useState, type ReactNode } from "react";
import { ariaSort, nextSortState, sortRows, type SortDirection, type SortState, type SortValue } from "./sort";

export interface Column<Row> {
  readonly key: string;
  readonly header: ReactNode;
  /** Right-aligns and applies tabular figures. Use for every money column. */
  readonly numeric?: boolean;
  readonly width?: string;
  readonly headerNote?: string;
  /** Omit to make the column unsortable. */
  readonly sortValue?: (row: Row) => SortValue;
  readonly render: (row: Row) => ReactNode;
}

export interface DataTableProps<Row> {
  readonly columns: readonly Column<Row>[];
  readonly rows: readonly Row[];
  readonly rowKey: (row: Row, index: number) => string;
  /** Rendered as a real <caption>: what this table is and what it excludes. */
  readonly caption?: ReactNode;
  readonly initialSort?: { readonly key: string; readonly direction: SortDirection };
  readonly empty?: ReactNode;
  readonly rowTone?: (row: Row) => "default" | "blocked" | "muted";
  readonly maxHeight?: string;
}

const TONE_ROW: Record<"default" | "blocked" | "muted", string> = {
  default: "",
  blocked: "bg-bad/5",
  muted: "text-ink-soft",
};

export function DataTable<Row>({
  columns,
  rows,
  rowKey,
  caption,
  initialSort,
  empty,
  rowTone,
  maxHeight,
}: DataTableProps<Row>) {
  const [sort, setSort] = useState<SortState | null>(
    initialSort === undefined ? null : { key: initialSort.key, direction: initialSort.direction },
  );

  const sorted = useMemo(() => {
    if (sort === null) return rows;
    const column = columns.find((c) => c.key === sort.key);
    if (column === undefined || column.sortValue === undefined) return rows;
    const getValue = column.sortValue;
    return sortRows(rows, getValue, sort.direction);
  }, [rows, columns, sort]);

  return (
    <div
      className="min-w-0 overflow-x-auto overflow-y-auto"
      style={maxHeight === undefined ? undefined : { maxHeight }}
    >
      <table className="w-full min-w-max border-collapse text-[12px]">
        {caption !== undefined && (
          <caption className="border-b border-line px-3 py-2 text-left text-[11px] text-ink-soft">
            {caption}
          </caption>
        )}
        <thead className="sticky top-0 z-10 bg-panel">
          <tr>
            {columns.map((column) => {
              const sortable = column.sortValue !== undefined;
              const active = sort !== null && sort.key === column.key;
              return (
                <th
                  key={column.key}
                  scope="col"
                  aria-sort={sortable ? ariaSort(sort, column.key) : undefined}
                  style={column.width === undefined ? undefined : { width: column.width }}
                  className={[
                    "border-b border-line px-3 py-1.5 font-semibold whitespace-nowrap",
                    column.numeric === true ? "text-right" : "text-left",
                    active ? "text-accent" : "text-ink-soft",
                  ].join(" ")}
                >
                  {sortable ? (
                    <button
                      type="button"
                      title={column.headerNote}
                      onClick={() => setSort((current) => nextSortState(current, column.key))}
                      className="inline-flex items-center gap-1 hover:text-accent"
                    >
                      <span>{column.header}</span>
                      <span aria-hidden="true" className="text-[9px]">
                        {sort !== null && active ? (sort.direction === "asc" ? "▲" : "▼") : "↕"}
                      </span>
                    </button>
                  ) : (
                    <span title={column.headerNote}>{column.header}</span>
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.length === 0 ? (
            <tr>
              <td colSpan={Math.max(columns.length, 1)} className="px-3 py-6 text-[12px] text-ink-soft">
                {empty ?? "No rows."}
              </td>
            </tr>
          ) : (
            sorted.map((row, index) => {
              const tone = rowTone === undefined ? "default" : rowTone(row);
              return (
                <tr key={rowKey(row, index)} className={`border-b border-line last:border-b-0 ${TONE_ROW[tone]}`}>
                  {columns.map((column) => (
                    <td
                      key={column.key}
                      className={[
                        "px-3 py-1.5 align-top",
                        column.numeric === true ? "text-right tabular-nums" : "text-left",
                      ].join(" ")}
                    >
                      {column.render(row)}
                    </td>
                  ))}
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}
