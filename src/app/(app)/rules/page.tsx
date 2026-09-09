/**
 * Platform rule provenance — every settlement and channel-eligibility row on
 * file, with the source it came from and how far it can be trusted.
 *
 * This page exists because the alternative is authority theater. A settlement
 * quote is only as good as the row behind it, so every row shows its
 * dimensions, its effective window, its value, its source URL, its as-of date
 * and its verification status — and a row that is `unverified` or `inferred`
 * says so on its face, via the shared `RuleSourceNote`.
 *
 * Note the two fail-closed rules are NOT the same rule. Quoting fails closed;
 * import never does.
 */
import type { Metadata } from "next";
import Link from "next/link";
import {
  Badge,
  Page,
  Panel,
  RuleSourceNote,
  Section,
  date as fmtDate,
  money as fmtMoney,
  percentFromPpm,
} from "@/components/ui";
import { money } from "@/contracts";
import {
  IMPORT_NEVER_FAILS_CLOSED,
  QUOTING_FAILS_CLOSED,
  ruleProvenanceView,
} from "@/composition/site/rules-view";

export const metadata: Metadata = { title: "Platform rules — Crosscourse" };

const cell = "border-b border-line px-3 py-1.5 align-top text-left";
const headCell = "border-b border-line px-3 py-1.5 text-left font-semibold text-ink-soft";

export default function RulesPage() {
  const view = ruleProvenanceView();

  return (
    <Page
      title="Platform rules"
      breadcrumb={[{ label: "Crosscourse", href: "/" }, { label: "Platform rules" }]}
      subtitle={
        <>
          Two policies are on file, not a rules database: settlement arithmetic and one
          subscription programme&rsquo;s channel eligibility. Every row below is effective-dated
          and carries the source it was read from.
        </>
      }
    >
      <Panel
        title="How far these rows can be trusted"
        note={`Snapshot ${view.snapshotId} · version ${view.version}`}
      >
        <div className="flex flex-col gap-3">
          <p className="flex flex-wrap items-center gap-2 text-[12px] text-ink-soft">
            <Badge tone="good">{view.counts.verified} verified</Badge>
            <Badge tone="warn">{view.counts.unverified} unverified</Badge>
            <Badge tone="warn">{view.counts.inferred} inferred</Badge>
            <span>
              Verified means the number was read off the platform&rsquo;s own published policy.
              Unverified means it came from an announcement that has not been confirmed against
              post-change behaviour. Inferred means it is a modelling assumption and is not
              published policy at all.
            </span>
          </p>
          <p className="text-[12px] leading-5 text-ink-soft">{QUOTING_FAILS_CLOSED}</p>
          <p className="text-[12px] leading-5 text-ink-soft">{IMPORT_NEVER_FAILS_CLOSED}</p>
        </div>
      </Panel>

      {/* ------------------------------------------------------------ settlement */}
      {view.settlement.map((rule) => (
        <Panel
          key={rule.id}
          title={`Settlement · ${rule.platform}`}
          note={`${rule.id} · effective ${fmtDate(rule.effectiveFrom)} → ${
            rule.effectiveTo === "open" ? "open" : fmtDate(rule.effectiveTo)
          }`}
          actions={
            rule.uncertain ? <Badge tone="warn">Uncertain row</Badge> : <Badge tone="good">Verified</Badge>
          }
        >
          <div className="flex flex-col gap-4">
            <Section
              heading="Dimensions"
              description="Matched exactly. A combination with no row on file produces no quote."
            >
              <ul className="flex flex-wrap gap-x-6 gap-y-1 text-[12px]">
                {rule.dimensions.map((d) => (
                  <li key={d.label}>
                    <span className="text-ink-soft">{d.label}: </span>
                    <span className="font-mono">{d.value}</span>
                  </li>
                ))}
              </ul>
            </Section>

            <Section heading="Pre-commission fees" description="Deducted from the gross before any commission is computed.">
              <div className="min-w-0 overflow-x-auto">
                <table className="w-full min-w-max border-collapse text-[12px]">
                  <thead>
                    <tr>
                      <th scope="col" className={headCell}>Code</th>
                      <th scope="col" className={headCell}>Fee</th>
                      <th scope="col" className={headCell}>Rate</th>
                      <th scope="col" className={headCell}>Fixed</th>
                      <th scope="col" className={headCell}>Applies from gross</th>
                      <th scope="col" className={headCell}>Payment methods</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rule.fees.map((fee) => (
                      <tr key={fee.code}>
                        <td className={`${cell} font-mono`}>{fee.code}</td>
                        <td className={cell}>{fee.label}</td>
                        <td className={`${cell} tabular-nums`}>{percentFromPpm(fee.ratePpm)}</td>
                        <td className={`${cell} tabular-nums`}>
                          {fmtMoney(money(fee.fixedMinor, fee.currency))}
                        </td>
                        <td className={`${cell} tabular-nums`}>
                          {fee.minGrossMinor === undefined
                            ? "any"
                            : fmtMoney(money(fee.minGrossMinor, fee.currency))}
                        </td>
                        <td className={cell}>
                          {fee.paymentMethods.length === 0 ? "all" : fee.paymentMethods.join(", ")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Section>

            <Section
              heading="Commission and cash timing"
              description="The affiliate rate applies to the NET, after the fees above. Co-producers take a share of the post-affiliate remainder; the producer takes the residual."
            >
              <ul className="grid grid-cols-1 gap-x-8 gap-y-1 text-[12px] sm:grid-cols-2">
                <li>
                  <span className="text-ink-soft">Affiliate rate (on net): </span>
                  <span className="tabular-nums">{percentFromPpm(rule.affiliateRatePpm)}</span>
                </li>
                <li>
                  <span className="text-ink-soft">Rounding: </span>
                  <span className="font-mono">{rule.rounding}</span>
                </li>
                <li>
                  <span className="text-ink-soft">Refund window: </span>
                  <span className="tabular-nums">{rule.refundWindowDays} days</span>
                </li>
                <li>
                  <span className="text-ink-soft">Settlement lag: </span>
                  <span className="tabular-nums">{rule.settlementLagDays} days</span>
                </li>
                <li>
                  <span className="text-ink-soft">Reserve rate: </span>
                  <span className="tabular-nums">{percentFromPpm(rule.reserveRatePpm)}</span>
                </li>
                <li>
                  <span className="text-ink-soft">Reserve hold: </span>
                  <span className="tabular-nums">{rule.reserveHoldDays} days</span>
                </li>
              </ul>
            </Section>

            <RuleSourceNote source={rule.source} />
          </div>
        </Panel>
      ))}

      {/* ------------------------------------------------------- channel eligibility */}
      {view.channels.map((rule) => (
        <Panel
          key={rule.id}
          title={`Channel eligibility · ${rule.channelLabel}`}
          note={`${rule.id} · effective ${fmtDate(rule.effectiveFrom)} → ${
            rule.effectiveTo === "open" ? "open" : fmtDate(rule.effectiveTo)
          }`}
          actions={
            rule.uncertain ? <Badge tone="warn">Uncertain row</Badge> : <Badge tone="good">Verified</Badge>
          }
        >
          <div className="flex flex-col gap-4">
            <Section
              heading="Accepted production tiers"
              description="Production tier and distribution channel are one coupled decision. A tier this channel rejects cannot be launched into it."
            >
              <div className="flex flex-col gap-2">
                <p className="flex flex-wrap items-center gap-2 text-[12px]">
                  <span className="w-20 text-ink-soft">Accepted</span>
                  {rule.acceptedTiers.map((t) => (
                    <Badge key={t.tier} tone="good">
                      {t.label}
                    </Badge>
                  ))}
                </p>
                <p className="flex flex-wrap items-center gap-2 text-[12px]">
                  <span className="w-20 text-ink-soft">Rejected</span>
                  {rule.rejectedTiers.length === 0 ? (
                    <span className="text-ink-soft">none</span>
                  ) : (
                    rule.rejectedTiers.map((t) => (
                      <Badge key={t.tier} tone="bad">
                        {t.label}
                      </Badge>
                    ))
                  )}
                </p>
              </div>
            </Section>

            {rule.requirements.length > 0 && (
              <Section
                heading="Declared requirements"
                description="Recorded as operator declarations. Crosscourse does not verify that they are met."
              >
                <ul className="flex flex-col gap-1 text-[12px] text-ink-soft">
                  {rule.requirements.map((req) => (
                    <li key={req} className="border-l-2 border-line pl-3">
                      {req}
                    </li>
                  ))}
                </ul>
              </Section>
            )}

            <RuleSourceNote source={rule.source} />
          </div>
        </Panel>
      ))}

      <Panel
        title="Channels with no rule on file"
        note="Absence of a rule is not permission."
      >
        {view.channelsWithoutRule.length === 0 ? (
          <p className="text-[12px] text-ink-soft">Every channel has an eligibility row.</p>
        ) : (
          <div className="flex flex-col gap-2">
            <ul className="flex flex-wrap gap-2">
              {view.channelsWithoutRule.map((c) => (
                <li key={c.channel}>
                  <Badge tone="neutral">{c.label}</Badge>
                </li>
              ))}
            </ul>
            <p className="text-[12px] leading-5 text-ink-soft">
              These channels resolve to a named &ldquo;no rule on file&rdquo; result rather than
              borrowing a neighbouring channel&rsquo;s answer. Whether a dubbed edition may be
              published on a marketplace is a different question from whether a subscription
              programme will carry it, and answering the second with the first would be a guess
              wearing a rule&rsquo;s clothes.
            </p>
          </div>
        )}
      </Panel>

      <p className="text-[12px] text-ink-soft">
        These rows drive the settlement quotes on the{" "}
        <Link href="/ledger" className="text-accent underline decoration-dotted">
          ledger
        </Link>{" "}
        and the channel gate on every committed edition. The reasoning behind the numbers they feed
        is on the{" "}
        <Link href="/methodology" className="text-accent underline decoration-dotted">
          methodology page
        </Link>
        .
      </p>
    </Page>
  );
}
