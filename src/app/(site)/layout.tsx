/**
 * The public site frame.
 *
 * The site is allowed to be more expressive than the operator console, but it
 * is not allowed to be a different product: same tokens, same hairline rules,
 * same restraint. No gradients, no emoji, no stock photography, no illustration
 * standing in for an argument. The only thing carrying the page is type.
 */
import type { ReactNode } from "react";
import Link from "next/link";
import { CORPUS_VERSION, ENGINE_VERSION } from "@/contracts";
import { APP_LINKS, PRODUCT_NAME, SITE_NAV, TAGLINE } from "@/composition/site/content";

export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-paper text-ink">
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-5xl flex-wrap items-baseline gap-x-6 gap-y-2 px-6 py-4">
          <Link href="/" className="text-[15px] font-semibold tracking-tight hover:text-accent">
            {PRODUCT_NAME}
          </Link>
          <nav aria-label="Site" className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
            {SITE_NAV.filter((l) => l.href !== "/").map((link) => (
              <Link
                key={link.href}
                href={link.href}
                title={link.hint}
                className="text-[13px] text-ink-soft hover:text-accent"
              >
                {link.label}
              </Link>
            ))}
          </nav>
          <Link
            href="/opportunities"
            className="ml-auto rounded border border-accent px-3 py-1 text-[13px] font-medium text-accent hover:bg-accent-soft"
          >
            Open the console
          </Link>
        </div>
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-5xl flex-col gap-3 px-6 py-8 text-[12px] text-ink-soft">
          <p className="max-w-2xl leading-5">
            {PRODUCT_NAME} — {TAGLINE} A deployed demo on a simulated corpus. It makes no legal,
            tax or accounting determination, and it never transmits funds.
          </p>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-5 gap-y-1">
            {[...SITE_NAV, ...APP_LINKS].map((link) => (
              <Link key={`footer-${link.href}`} href={link.href} className="hover:text-accent">
                {link.label}
              </Link>
            ))}
          </nav>
          <p className="font-mono text-[11px]">
            engine {ENGINE_VERSION} · corpus {CORPUS_VERSION}
          </p>
        </div>
      </footer>
    </div>
  );
}
