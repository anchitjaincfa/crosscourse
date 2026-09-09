/**
 * Filters as a plain GET form.
 *
 * No client state: the URL is the filter, so a shared link lands on the same
 * rows and a refresh does not lose the operator's place.
 */
import type { ReactNode } from "react";

export interface SelectFilter {
  readonly name: string;
  readonly label: string;
  readonly value: string;
  readonly anyLabel: string;
  readonly options: readonly { readonly value: string; readonly label: string }[];
}

export function FilterForm({
  action,
  filters,
  children,
}: {
  readonly action: string;
  readonly filters: readonly SelectFilter[];
  readonly children?: ReactNode;
}) {
  return (
    <form method="get" action={action} className="flex flex-wrap items-end gap-3">
      {filters.map((filter) => (
        <label key={filter.name} className="flex flex-col gap-1 text-[11px] text-ink-soft">
          <span className="font-semibold uppercase tracking-wider">{filter.label}</span>
          <select
            name={filter.name}
            defaultValue={filter.value}
            className="min-w-44 rounded border border-line bg-panel px-2 py-1 text-[12px] text-ink"
          >
            <option value="">{filter.anyLabel}</option>
            {filter.options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      ))}
      {children}
      <button
        type="submit"
        className="rounded border border-accent px-2.5 py-1 text-[12px] font-semibold text-accent hover:bg-accent-soft"
      >
        Apply
      </button>
    </form>
  );
}
