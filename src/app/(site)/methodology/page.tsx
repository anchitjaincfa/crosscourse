/**
 * Methodology — how the product decides, stated plainly enough to be checked.
 *
 * Every rule on this page is a rule the code actually enforces, and each one is
 * paired with the failure it exists to prevent. A methodology page that lists
 * only the rules is marketing; the failure mode is the part that makes it
 * checkable.
 */
import type { Metadata } from "next";
import Link from "next/link";
import { ScopeLabel } from "@/components/ScopeLabel";
import { METHOD_POINTS, PRODUCT_NAME, SIMULATION_DETAILS } from "@/composition/site/content";

export const metadata: Metadata = {
  title: `Methodology — ${PRODUCT_NAME}`,
  description:
    "Gates are boolean and blocking. Three numbers, never blended. Evidence widens intervals " +
    "mechanically. Forecasts freeze at commit. Synthetic history validates nothing.",
};

export default function MethodologyPage() {
  return (
    <div className="mx-auto max-w-5xl px-6">
      <section className="border-b border-line py-14">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">
          Methodology
        </p>
        <h1 className="mt-4 max-w-3xl text-[32px] font-semibold leading-[1.2] tracking-tight">
          How Crosscourse decides, stated plainly enough to be checked
        </h1>
        <p className="mt-5 max-w-2xl text-[15px] leading-7 text-ink-soft">
          Six rules govern every number in this product. They are not preferences: each one exists
          because the alternative produces a figure that looks more decisive and is worth less.
          Where a rule rules something out, the thing it rules out is named.
        </p>
        <div className="mt-8 max-w-3xl">
          <ScopeLabel kind="forecast" />
        </div>
      </section>

      <section className="border-b border-line py-12">
        <ol className="flex flex-col gap-10">
          {METHOD_POINTS.map((point, i) => (
            <li key={point.id} className="grid grid-cols-1 gap-x-10 gap-y-3 md:grid-cols-[3rem_1fr]">
              <span
                aria-hidden="true"
                className="font-mono text-[13px] tabular-nums text-ink-soft md:pt-1"
              >
                {String(i + 1).padStart(2, "0")}
              </span>
              <div className="min-w-0 max-w-2xl">
                <h2 className="text-[19px] font-semibold tracking-tight">{point.title}</h2>
                <p className="mt-3 text-[14px] leading-6">{point.rule}</p>
                <p className="mt-3 text-[11px] font-semibold uppercase tracking-wider text-ink-soft">
                  Why
                </p>
                <p className="mt-1 text-[13px] leading-6 text-ink-soft">{point.why}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="border-b border-line py-12">
        <h2 className="text-[19px] font-semibold tracking-tight">Inside the simulation</h2>
        <p className="mt-3 max-w-2xl text-[14px] leading-6 text-ink-soft">
          The forecast is a Monte Carlo over declared assumptions. Everything about it that could
          change a result is stated here and stamped into the frozen snapshot, so a run can be
          reproduced rather than believed.
        </p>
        <dl className="mt-8 border-t border-line">
          {SIMULATION_DETAILS.map((detail) => (
            <div
              key={detail.label}
              className="grid grid-cols-1 gap-x-8 gap-y-1 border-b border-line py-4 sm:grid-cols-[12rem_1fr]"
            >
              <dt className="text-[13px] font-semibold tracking-tight">{detail.label}</dt>
              <dd className="min-w-0">
                <p className="text-[14px]">{detail.value}</p>
                <p className="mt-1 text-[13px] leading-6 text-ink-soft">{detail.note}</p>
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="py-12">
        <h2 className="text-[19px] font-semibold tracking-tight">What the numbers are not</h2>
        <ul className="mt-5 flex max-w-2xl list-none flex-col gap-3 text-[14px] leading-6 text-ink-soft">
          <li className="border-l-2 border-line pl-4">
            There is no risk-adjusted P50. A median is not risk-adjusted, and a number that pretends
            otherwise is the one an operator would act on without reading the other two.
          </li>
          <li className="border-l-2 border-line pl-4">
            There is no aggregate evidence grade for an opportunity. Grades belong to inputs, and
            feeding a summary of the inputs back into the inputs would be circular.
          </li>
          <li className="border-l-2 border-line pl-4">
            There is no partner match score and no conversion score. A checklist whose components
            are all visible is the only ranking aid this product offers for a partner.
          </li>
          <li className="border-l-2 border-line pl-4">
            There is no accuracy or calibration figure. Synthetic history cannot validate a model,
            and reporting one against a fixture would report the fixture.
          </li>
        </ul>
        <p className="mt-8 text-[14px] text-ink-soft">
          The platform rules behind the settlement and channel decisions are on file with their
          sources:{" "}
          <Link href="/rules" className="text-accent underline decoration-dotted">
            see every rule row, its source URL and its verification status
          </Link>
          .
        </p>
      </section>
    </div>
  );
}
