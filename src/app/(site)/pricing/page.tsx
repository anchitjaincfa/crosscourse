/**
 * Pricing — illustrative only.
 *
 * `ScopeLabel kind="pricing"` is mandatory here. Nothing on this page is
 * purchasable: there is no checkout, no plan selection, no trial, and no
 * implication that any of it is available. The plans exist to show what the
 * product would charge for, which is a design statement about where the work
 * actually is, not an offer.
 */
import type { Metadata } from "next";
import Link from "next/link";
import { ScopeLabel } from "@/components/ScopeLabel";
import { PRICING_PLANS, PRICING_PRINCIPLES, PRODUCT_NAME } from "@/composition/site/content";

export const metadata: Metadata = {
  title: `Pricing — ${PRODUCT_NAME}`,
  description:
    "Illustrative plans for a localization operator: seat plus active edition, with free " +
    "read-only seats for rights holders and partners. Nothing is purchasable.",
};

export default function PricingPage() {
  return (
    <div className="mx-auto max-w-5xl px-6">
      <section className="border-b border-line py-14">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">Pricing</p>
        <h1 className="mt-4 max-w-3xl text-[32px] font-semibold leading-[1.2] tracking-tight">
          Priced on operators and active editions
        </h1>
        <p className="mt-5 max-w-2xl text-[15px] leading-7 text-ink-soft">
          A workspace with one operator and forty live editions is more work to run than four
          operators with two. So the shape is a seat charge plus a charge per active edition, and
          the counterparties who only need to read a statement are never charged at all.
        </p>
        <div className="mt-8 max-w-3xl">
          <ScopeLabel kind="pricing" />
        </div>
      </section>

      <section className="border-b border-line py-12">
        <div className="grid grid-cols-1 gap-px overflow-hidden rounded-md border border-line bg-line lg:grid-cols-3">
          {PRICING_PLANS.map((plan) => (
            <article key={plan.id} className="flex flex-col bg-panel p-6">
              <h2 className="text-[17px] font-semibold tracking-tight">{plan.name}</h2>
              <p className="mt-1.5 min-h-[2.5rem] text-[13px] leading-5 text-ink-soft">
                {plan.forWhom}
              </p>
              <p className="mt-5 text-[28px] font-semibold tabular-nums tracking-tight">
                {plan.price}
              </p>
              <p className="mt-1 text-[12px] text-ink-soft">{plan.unit}</p>
              <p className="mt-3 border-t border-line pt-3 text-[13px] tabular-nums">
                {plan.editionLine}
              </p>
              <ul className="mt-5 flex flex-col gap-2 text-[13px] leading-5 text-ink-soft">
                {plan.includes.map((item) => (
                  <li key={item} className="flex gap-2">
                    <span aria-hidden="true" className="text-ink-soft">
                      ·
                    </span>
                    <span className="min-w-0">{item}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-6 border-t border-line pt-3 text-[11px] uppercase tracking-wider text-ink-soft">
                Illustrative · not purchasable
              </p>
            </article>
          ))}
        </div>
      </section>

      <section className="border-b border-line py-12">
        <h2 className="text-[19px] font-semibold tracking-tight">Why it is shaped this way</h2>
        <dl className="mt-6 grid grid-cols-1 gap-x-10 gap-y-6 sm:grid-cols-3">
          {PRICING_PRINCIPLES.map((principle) => (
            <div key={principle.headline} className="min-w-0">
              <dt className="text-[14px] font-semibold tracking-tight">{principle.headline}</dt>
              <dd className="mt-1.5 text-[13px] leading-6 text-ink-soft">{principle.body}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="py-12">
        <p className="max-w-2xl text-[14px] leading-6 text-ink-soft">
          There is no checkout here and no availability is implied. The thing worth looking at is
          the product:{" "}
          <Link href="/opportunities" className="text-accent underline decoration-dotted">
            open the console on the simulated corpus
          </Link>
          , or read{" "}
          <Link href="/methodology" className="text-accent underline decoration-dotted">
            how it decides
          </Link>
          .
        </p>
      </section>
    </div>
  );
}
