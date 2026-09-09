/**
 * Print support for the two printable documents.
 *
 * The console chrome — top bar, side navigation, role switcher — is rendered by
 * a layout this file does not own and must not change, so the print stylesheet
 * works by visibility rather than by reaching into that layout: everything is
 * hidden, the document root is shown, and the document is promoted to the top
 * of the page. That keeps the printed artefact clean without a single change to
 * anyone else's component.
 *
 * There is no PDF library here. A browser's own print-to-PDF is better than
 * anything this product would ship, and it costs no dependency.
 */
import type { ReactNode } from "react";

export const PRINT_ROOT_CLASS = "cc-print-root";
export const NO_PRINT_CLASS = "cc-no-print";

/** Injected by both printable documents. Scoped to `@media print` only. */
export function PrintStyles() {
  return (
    <style>{`
      @media print {
        html, body { background: #ffffff !important; }
        body * { visibility: hidden !important; }
        .${PRINT_ROOT_CLASS}, .${PRINT_ROOT_CLASS} * { visibility: visible !important; }
        .${PRINT_ROOT_CLASS} {
          position: absolute; inset: 0 auto auto 0;
          width: 100%; max-width: none; margin: 0; padding: 0 0 24pt 0;
          color: #000000; background: #ffffff;
          font-size: 10pt; line-height: 1.4;
        }
        .${NO_PRINT_CLASS} { display: none !important; }
        .${PRINT_ROOT_CLASS} a { color: #000000; text-decoration: none; }
        .${PRINT_ROOT_CLASS} table { page-break-inside: auto; }
        .${PRINT_ROOT_CLASS} tr { page-break-inside: avoid; page-break-after: auto; }
        .${PRINT_ROOT_CLASS} thead { display: table-header-group; }
        .${PRINT_ROOT_CLASS} .cc-page-break { page-break-before: always; }
        .${PRINT_ROOT_CLASS} .cc-keep { page-break-inside: avoid; }
      }
      @page { margin: 14mm; }
    `}</style>
  );
}

/** The on-screen frame around a printable document. */
export function PrintDocument({
  children,
  actions,
}: {
  readonly children: ReactNode;
  readonly actions?: ReactNode;
}) {
  return (
    <div className="mx-auto max-w-4xl px-6 py-6">
      <PrintStyles />
      {actions !== undefined && (
        <div className={`${NO_PRINT_CLASS} mb-4 flex flex-wrap items-center gap-3`}>{actions}</div>
      )}
      <article className={`${PRINT_ROOT_CLASS} rounded-md border border-line bg-panel p-8 print:border-0 print:p-0`}>
        {children}
      </article>
    </div>
  );
}

/** A hairline-ruled heading, used identically by the memo and the statement. */
export function DocSection({
  heading,
  note,
  children,
}: {
  readonly heading: string;
  readonly note?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <section className="mt-7">
      <h2 className="border-b border-line pb-1 text-[11px] font-semibold uppercase tracking-[0.15em] text-ink-soft">
        {heading}
      </h2>
      {note !== undefined && <p className="mt-2 text-[11px] leading-5 text-ink-soft">{note}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}
