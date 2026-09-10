"use client";

/**
 * Primary navigation for the operator console.
 *
 * Decision supported: an operator moving between "can this be made" (Rights),
 * "is it worth making" (Forecasts, Allocation) and "did everyone get paid"
 * (Ledger, Statements) should never lose their place. The active section is
 * derived from the URL, not from state, so a refresh or a shared link lands in
 * the same place.
 *
 * Navigation is NOT authorization. Every link here still hits a repository that
 * filters by tenant and audience; hiding an item would only hide a mistake.
 */
import Link from "next/link";
import { usePathname } from "next/navigation";

export interface NavItem {
  readonly href: string;
  readonly label: string;
  readonly hint: string;
}

export const NAV_ITEMS: readonly NavItem[] = [
  { href: "/opportunities", label: "Opportunities", hint: "Pipeline of course × locale candidates" },
  { href: "/rights", label: "Rights", hint: "Declared grants, clearance and consent" },
  { href: "/studio", label: "Studio", hint: "Production pipeline and quality checks" },
  { href: "/partners", label: "Partners", hint: "Co-producers, affiliates and reviewers" },
  { href: "/ledger", label: "Ledger", hint: "Imported transactions and reconciliation" },
  { href: "/statements", label: "Statements", hint: "Party statements and payout states" },
  { href: "/forecasts", label: "Forecasts", hint: "Frozen snapshots and variance" },
  { href: "/allocation", label: "Allocation", hint: "Where the next unit of capital goes" },
  { href: "/audit", label: "Audit", hint: "Who changed what, and when" },
  { href: "/exports", label: "Exports", hint: "Reproducible extracts of what you see" },
  { href: "/rules", label: "Platform rules", hint: "The rule snapshot every gate and split is read from" },
];

function isActive(pathname: string | null, href: string): boolean {
  if (pathname === null) return false;
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function SideNav({ items = NAV_ITEMS }: { readonly items?: readonly NavItem[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Sections" className="flex flex-col gap-px py-2">
      {items.map((item) => {
        const active = isActive(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            title={item.hint}
            className={[
              "mx-2 rounded px-3 py-1.5 text-[13px] leading-5 transition-colors",
              active
                ? "bg-accent-soft font-semibold text-accent"
                : "text-ink-soft hover:bg-accent-soft/60 hover:text-ink",
            ].join(" ")}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
