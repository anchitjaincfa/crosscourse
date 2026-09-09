/**
 * The public overview.
 *
 * It argues one thing: the trade is real, and the naive version of it is a
 * to-do list rather than a business. Four things decide whether it works, and
 * this page names all four honestly — including the ones that make the
 * opportunity smaller than it first looks.
 */
import type { Metadata } from "next";
import Link from "next/link";
import { ScopeLabel } from "@/components/ScopeLabel";
import {
  APP_LINKS,
  HARD_PARTS,
  HERO_LEDE,
  HERO_SUPPORT,
  HOW_IT_WORKS,
  PRODUCT_NAME,
  TAGLINE,
  WHAT_THIS_BUILD_IS,
} from "@/composition/site/content";

export const metadata: Metadata = {
  title: `${PRODUCT_NAME} — rights and royalties for localized course editions`,
  description:
    "Decide what can legally be made, what is worth making, track production of it, and pay " +
    "everyone correctly. A demo on a simulated corpus.",
};

export default function OverviewPage() {
  return (
    <div className="mx-auto max-w-5xl px-6">
      {/* ------------------------------------------------------------ hero */}
      <section className="border-b border-line py-16">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">
          {PRODUCT_NAME}
        </p>
        <h1 className="mt-4 max-w-3xl text-[34px] font-semibold leading-[1.15] tracking-tight sm:text-[42px]">
          {TAGLINE}
        </h1>
        <p className="mt-6 max-w-2xl text-[15px] leading-7 text-ink-soft">{HERO_LEDE}</p>
        <p className="mt-4 max-w-2xl text-[15px] leading-7 text-ink-soft">{HERO_SUPPORT}</p>

        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Link
            href="/opportunities"
            className="rounded border border-accent bg-accent-soft px-4 py-2 text-[13px] font-semibold text-accent hover:underline"
          >
            Open the console
          </Link>
          <Link
            href="/methodology"
            className="rounded border border-line px-4 py-2 text-[13px] font-medium text-ink-soft hover:border-accent hover:text-accent"
          >
            Read the methodology
          </Link>
        </div>

        <div className="mt-10 max-w-3xl">
          <ScopeLabel kind="simulated" />
        </div>
      </section>

      {/* ------------------------------------------------- the four hard parts */}
      <section className="border-b border-line py-14">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.2em] text-ink-soft">
          What actually decides it
        </h2>
        <ol className="mt-8 flex flex-col gap-10">
          {HARD_PARTS.map((part, i) => (
            <li key={part.id} className="grid grid-cols-1 gap-x-10 gap-y-3 md:grid-cols-[3rem_1fr]">
              <span
                aria-hidden="true"
                className="font-mono text-[13px] tabular-nums text-ink-soft md:pt-1"
              >
                {String(i + 1).padStart(2, "0")}
              </span>
              <div className="min-w-0 max-w-2xl">
                <h3 className="text-[20px] font-semibold tracking-tight">{part.headline}</h3>
                <p className="mt-2 text-[15px] leading-6 text-accent">{part.claim}</p>
                <p className="mt-3 text-[14px] leading-6 text-ink-soft">{part.body}</p>
                <p className="mt-3 border-l-2 border-line pl-4 text-[13px] leading-6 text-ink-soft">
                  {part.mechanism}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* --------------------------------------------------------- how it works */}
      <section className="border-b border-line py-14">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.2em] text-ink-soft">
          How it works
        </h2>
        <p className="mt-3 max-w-2xl text-[14px] leading-6 text-ink-soft">
          Gates, then forecast, then production, then money. In that order, because a number
          computed for an edition that cannot legally be made is worse than no number at all.
        </p>
        <div className="mt-8 grid grid-cols-1 gap-px overflow-hidden rounded-md border border-line bg-line sm:grid-cols-2">
          {HOW_IT_WORKS.map((step) => (
            <article key={step.id} className="bg-panel p-5">
              <p className="font-mono text-[12px] tabular-nums text-accent">{step.step}</p>
              <h3 className="mt-2 text-[16px] font-semibold tracking-tight">{step.title}</h3>
              <p className="mt-2 text-[13px] leading-6 text-ink-soft">{step.body}</p>
            </article>
          ))}
        </div>
      </section>

      {/* ---------------------------------------------------- what this build is */}
      <section className="border-b border-line py-14">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.2em] text-ink-soft">
          What this build is
        </h2>
        <p className="mt-3 max-w-2xl text-[14px] leading-6 text-ink-soft">
          The interesting claims a product like this can make are the ones it declines to make.
          These are the limits, stated before you find them.
        </p>
        <dl className="mt-8 grid grid-cols-1 gap-x-10 gap-y-6 sm:grid-cols-2">
          {WHAT_THIS_BUILD_IS.map((claim) => (
            <div key={claim.headline} className="min-w-0">
              <dt className="text-[14px] font-semibold tracking-tight">{claim.headline}</dt>
              <dd className="mt-1.5 text-[13px] leading-6 text-ink-soft">{claim.body}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* -------------------------------------------------------------- app links */}
      <section className="py-14">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.2em] text-ink-soft">
          Go and look
        </h2>
        <ul className="mt-6 flex flex-col divide-y divide-[var(--color-line)] border-y border-line">
          {APP_LINKS.map((link) => (
            <li key={link.href}>
              <Link
                href={link.href}
                className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-4 hover:text-accent"
              >
                <span className="text-[15px] font-semibold tracking-tight">{link.label}</span>
                <span className="text-[13px] text-ink-soft">{link.hint}</span>
                <span aria-hidden="true" className="ml-auto text-[13px] text-ink-soft">
                  →
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
