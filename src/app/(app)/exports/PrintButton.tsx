"use client";

/**
 * The only client component on the export surfaces, and it does one thing:
 * open the browser's own print dialogue. Print-to-PDF is the browser's job.
 */
export function PrintButton({ label = "Print / save as PDF" }: { readonly label?: string }) {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="rounded border border-accent px-3 py-1 text-[12px] font-medium text-accent hover:bg-accent-soft"
    >
      {label}
    </button>
  );
}
