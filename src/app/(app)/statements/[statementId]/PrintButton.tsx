"use client";

/** Opens the browser print dialog. The print stylesheet lives on the page. */
export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="cc-noprint rounded border border-line px-2 py-1 text-[12px] font-medium text-ink-soft hover:border-accent hover:text-accent"
    >
      Print statement
    </button>
  );
}
