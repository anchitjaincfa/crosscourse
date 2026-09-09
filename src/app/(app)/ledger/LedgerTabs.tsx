/**
 * The ledger's four surfaces, in the order an operator works through them:
 * import what the platform reported, read the events, read the postings, then
 * check the quote against the report.
 */
import Link from "next/link";

const TABS: readonly { readonly href: string; readonly label: string; readonly hint: string }[] = [
  { href: "/ledger", label: "Events", hint: "Every imported transaction" },
  { href: "/ledger/import", label: "Import", hint: "Ingest a platform report" },
  { href: "/ledger/journals", label: "Journals", hint: "Double-entry postings" },
  { href: "/ledger/reconciliation", label: "Reconciliation", hint: "Reported against quoted" },
];

export function LedgerTabs({ active }: { readonly active: string }) {
  return (
    <nav aria-label="Ledger sections" className="flex flex-wrap items-center gap-1 border-b border-line pb-2">
      {TABS.map((tab) => {
        const current = tab.href === active;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            title={tab.hint}
            aria-current={current ? "page" : undefined}
            className={[
              "rounded px-2.5 py-1 text-[12px] leading-5",
              current
                ? "bg-accent-soft font-semibold text-accent"
                : "text-ink-soft hover:bg-accent-soft/60 hover:text-ink",
            ].join(" ")}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
