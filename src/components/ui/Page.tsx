/**
 * Page-level layout primitives.
 *
 * Decision supported: every surface in this console reads the same way — what
 * am I looking at (title), what does it mean (subtitle), what can I do
 * (actions), where am I (breadcrumb). Consistency is what lets an operator
 * scan a page they have never seen before.
 */
import type { ReactNode } from "react";

export interface Crumb {
  readonly label: string;
  readonly href?: string;
}

export interface PageProps {
  readonly title: string;
  readonly subtitle?: ReactNode;
  readonly actions?: ReactNode;
  readonly breadcrumb?: readonly Crumb[];
  /** Scope labels and banners that must sit above the content. */
  readonly notice?: ReactNode;
  readonly children: ReactNode;
}

export function Page({ title, subtitle, actions, breadcrumb, notice, children }: PageProps) {
  return (
    <div className="min-w-0 px-5 py-5">
      {breadcrumb !== undefined && breadcrumb.length > 0 && (
        <nav aria-label="Breadcrumb" className="mb-2">
          <ol className="flex flex-wrap items-center gap-1 text-[11px] text-ink-soft">
            {breadcrumb.map((crumb, i) => (
              <li key={`${crumb.label}-${i}`} className="flex items-center gap-1">
                {i > 0 && <span aria-hidden="true">/</span>}
                {crumb.href !== undefined ? (
                  <a href={crumb.href} className="hover:text-accent hover:underline">
                    {crumb.label}
                  </a>
                ) : (
                  <span>{crumb.label}</span>
                )}
              </li>
            ))}
          </ol>
        </nav>
      )}

      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-3">
        <div className="min-w-0">
          <h1 className="text-[17px] font-semibold tracking-tight">{title}</h1>
          {subtitle !== undefined && (
            <div className="mt-1 max-w-3xl text-[13px] leading-5 text-ink-soft">{subtitle}</div>
          )}
        </div>
        {actions !== undefined && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </div>

      {notice !== undefined && <div className="mt-3 flex flex-col gap-2">{notice}</div>}
      <div className="mt-4 flex min-w-0 flex-col gap-4">{children}</div>
    </div>
  );
}

export interface PanelProps {
  readonly title?: ReactNode;
  readonly note?: ReactNode;
  readonly actions?: ReactNode;
  /** Removes internal padding for flush content such as a DataTable. */
  readonly flush?: boolean;
  readonly footer?: ReactNode;
  readonly children: ReactNode;
}

/** A bordered container. One idea per panel; no nesting beyond one level. */
export function Panel({ title, note, actions, flush = false, footer, children }: PanelProps) {
  return (
    <section className="min-w-0 rounded-md border border-line bg-panel">
      {(title !== undefined || actions !== undefined) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2">
          <div className="min-w-0">
            {title !== undefined && <h2 className="text-[13px] font-semibold tracking-tight">{title}</h2>}
            {note !== undefined && <p className="mt-0.5 text-[11px] text-ink-soft">{note}</p>}
          </div>
          {actions !== undefined && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={flush ? "min-w-0" : "min-w-0 p-3"}>{children}</div>
      {footer !== undefined && (
        <div className="border-t border-line px-3 py-2 text-[11px] text-ink-soft">{footer}</div>
      )}
    </section>
  );
}

/** A labelled block inside a panel. Lighter than a Panel; never bordered. */
export function Section({
  heading,
  description,
  children,
}: {
  readonly heading: string;
  readonly description?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <h3 className="text-[11px] font-semibold uppercase tracking-wider text-ink-soft">{heading}</h3>
      {description !== undefined && <p className="mt-1 text-[12px] text-ink-soft">{description}</p>}
      <div className="mt-2 min-w-0">{children}</div>
    </div>
  );
}

/** A row of filters or actions above a table. Wraps rather than scrolls. */
export function Toolbar({
  children,
  right,
}: {
  readonly children?: ReactNode;
  readonly right?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-line bg-paper px-3 py-2">
      <div className="flex min-w-0 flex-wrap items-center gap-2">{children}</div>
      {right !== undefined && <div className="ml-auto flex items-center gap-2">{right}</div>}
    </div>
  );
}

/**
 * Empty is a state with a cause and a next step, never a blank rectangle. An
 * operator who cannot tell "nothing matched" from "nothing loaded" will assume
 * the worse of the two.
 */
export function EmptyState({
  title,
  detail,
  action,
}: {
  readonly title: string;
  readonly detail?: ReactNode;
  readonly action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-start gap-2 rounded border border-dashed border-line px-4 py-6">
      <p className="text-[13px] font-medium">{title}</p>
      {detail !== undefined && <p className="max-w-prose text-[12px] text-ink-soft">{detail}</p>}
      {action !== undefined && <div className="pt-1">{action}</div>}
    </div>
  );
}

/**
 * Two columns that collapse to one on narrow viewports. Used for
 * "the list" beside "the selected thing".
 */
export function SplitPane({
  primary,
  secondary,
  secondaryWidth = "narrow",
}: {
  readonly primary: ReactNode;
  readonly secondary: ReactNode;
  readonly secondaryWidth?: "narrow" | "wide";
}) {
  const width = secondaryWidth === "wide" ? "lg:w-[26rem]" : "lg:w-80";
  return (
    <div className="flex min-w-0 flex-col gap-4 lg:flex-row lg:items-start">
      <div className="min-w-0 flex-1">{primary}</div>
      <div className={`min-w-0 shrink-0 ${width}`}>{secondary}</div>
    </div>
  );
}
