/**
 * The rights-holder / partner portal.
 *
 * THIS IS A SECURITY BOUNDARY, NOT A VIEW TOGGLE.
 *
 * A prior build in this codebase's lineage leaked the full operator projection
 * into a partner portal because the server read a different field than the
 * client sent. The defence here is structural and sits two layers below this
 * file: every repository query carries a tenant predicate and, for a
 * `rights_holder` or `partner`, a party predicate — and a table that declares
 * no party dimension returns ZERO rows rather than all of them.
 *
 * This page therefore does exactly one thing with authorization: nothing. It
 * never fetches an operator projection and filters it, never accepts a party id
 * from the URL, and never constructs an AuthContext. It renders what the
 * caller's own context reached, and the composition layer throws if a foreign
 * row ever appears.
 *
 * What a counterparty sees: their editions, their statements, their payout
 * states. No operator economics, no other party's figures, no portfolio view.
 */
import Link from "next/link";
import { ROLE_LABEL, TIER_LABEL, CHANNEL_LABEL } from "@/contracts";
import { ScopeLabel } from "@/components/ScopeLabel";
import { Badge, EmptyState, KeyValue, Metric, MetricRow, Page, Panel, StatusDot, fmt } from "@/components/ui";
import { PAYOUT_STATE_COPY, PAYOUT_STATE_LABEL, loadPortalWorkspace } from "@/composition/statements";
import { availableIdentities, getAuthContext } from "@/server/auth/context";
import { switchAudienceAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function PortalPage() {
  const ctx = await getAuthContext();
  const { portal, views } = await loadPortalWorkspace(ctx);
  const identities = availableIdentities();

  return (
    <Page
      title="Counterparty portal"
      subtitle={
        <>
          What a rights holder or a local partner sees of their own deal. This is the audience
          projection itself, enforced in the repository layer — not a filtered copy of the operator
          console.
        </>
      }
      notice={
        <>
          <ScopeLabel kind="tax" />
          <p className="rounded border border-line px-3 py-2 text-[12px] leading-5 text-ink-soft">
            You are viewing as <strong className="text-ink">{ROLE_LABEL[portal.role]}</strong>
            {portal.partyId === null ? "" : ` · party ${String(portal.partyId)}`} ·{" "}
            {portal.displayName}. Capabilities held:{" "}
            <code className="font-mono">{portal.capabilities.join(", ")}</code>. Everything absent
            from this page is absent because a scoped query reached no rows, not because a control
            was hidden.
          </p>
        </>
      }
    >
      <Panel
        title="View as"
        note="Switching writes a signed session cookie server-side. It asks for a different context; it grants nothing."
      >
        <form action={switchAudienceAction} className="flex flex-wrap items-end gap-2">
          <label htmlFor="portal-identity" className="text-[12px] text-ink-soft">
            Audience
            <select
              id="portal-identity"
              name="userId"
              defaultValue={String(ctx.userId)}
              className="mt-1 block rounded border border-line bg-panel px-2 py-1 text-[12px] text-ink"
            >
              {identities.map((identity) => (
                <option key={String(identity.userId)} value={String(identity.userId)}>
                  {identity.displayName} — {ROLE_LABEL[identity.role]}
                </option>
              ))}
            </select>
          </label>
          <button
            type="submit"
            className="rounded border border-line px-2.5 py-1 text-[12px] font-medium text-ink-soft hover:border-accent hover:text-accent"
          >
            Switch audience
          </button>
        </form>
        <ul className="mt-3 flex flex-col gap-1 text-[11px] leading-4 text-ink-soft">
          {identities.map((identity) => (
            <li key={String(identity.userId)}>
              <strong className="text-ink">{ROLE_LABEL[identity.role]}:</strong> {identity.sees}
            </li>
          ))}
        </ul>
      </Panel>

      {portal.isCounterparty ? (
        <Panel title="Your statements" note="Only yours. The query carries your party id as a predicate.">
          {views.length === 0 ? (
            <EmptyState
              title="No statement has been issued to you in this workspace."
              detail="Statements are assembled per party per period from reconciled transactions. An empty list is a scoped query that reached no rows."
            />
          ) : (
            <div className="flex flex-col gap-4">
              {views.map((view) => (
                <div key={String(view.statement.id)} className="rounded border border-line p-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-[13px] font-semibold">
                      {fmt.dateRange(
                        view.statement.periodFrom.slice(0, 10),
                        view.statement.periodTo.slice(0, 10),
                      )}
                    </h3>
                    <StatusDot
                      tone={
                        view.statement.payoutState === "marked_paid"
                          ? "good"
                          : view.statement.payoutState === "approved"
                            ? "accent"
                            : "neutral"
                      }
                      label={PAYOUT_STATE_LABEL[view.statement.payoutState]}
                    />
                  </div>

                  <div className="mt-3">
                    <MetricRow>
                      <Metric label="Gross earned" value={fmt.money(view.statement.grossEarned)} />
                      <Metric
                        label="Withholding declared"
                        value={fmt.money(view.statement.withholdingDeclared)}
                        sublabel={
                          view.impliedRatePpm === null || view.impliedRatePpm === 0
                            ? "No withholding was declared on this statement."
                            : `${fmt.percentFromPpm(view.impliedRatePpm)} of the basis (${fmt.money(view.basis)}). A declared rate, not a tax determination.`
                        }
                      />
                      <Metric label="Net payable" value={fmt.money(view.statement.netPayable)} />
                    </MetricRow>
                  </div>

                  {view.hasExclusions && (
                    <p className="mt-3 rounded border border-warn px-3 py-2 text-[12px] text-ink">
                      <Badge tone="warn">
                        {fmt.integer(view.excludedUnreconciledCount)} excluded
                      </Badge>{" "}
                      Transactions in this period did not tie out and are therefore not on this
                      statement. They are not lost and they are not estimated: they stay off until
                      they reconcile.
                    </p>
                  )}

                  <p className="mt-3 text-[11px] leading-4 text-ink-soft">
                    {PAYOUT_STATE_COPY[view.statement.payoutState]}
                  </p>
                  <p className="mt-1 text-[11px]">
                    <Link href={`/statements/${view.statement.id}`} className="text-accent hover:underline">
                      Open the printable statement
                    </Link>
                  </p>
                </div>
              ))}
            </div>
          )}
        </Panel>
      ) : (
        <Panel title="You are the operator">
          <p className="max-w-3xl text-[12px] leading-5 text-ink-soft">
            An operator is not a counterparty, so this page has no narrower projection to show you:
            you already see every party. Switch to the rights holder or the local partner above and
            the same code path returns one party&rsquo;s rows, because the predicate changed — not
            because this page started hiding things. Their statements, exactly as they would see
            them, are listed below for reference.
          </p>
          <div className="mt-3 max-w-xl">
            <KeyValue
              rows={views.map((view) => ({
                label: view.statement.partyName,
                value: fmt.money(view.statement.netPayable),
                note: `${PAYOUT_STATE_LABEL[view.statement.payoutState]} · ${fmt.dateRange(view.statement.periodFrom.slice(0, 10), view.statement.periodTo.slice(0, 10))}`,
              }))}
            />
          </div>
        </Panel>
      )}

      <Panel title="Your editions" note="The editions your party is named on.">
        {portal.editionsNote !== null ? (
          <EmptyState title="No edition list is fetched for your role." detail={portal.editionsNote} />
        ) : portal.editions.length === 0 ? (
          <EmptyState
            title="You are not named on any edition in this workspace."
            detail="Access runs through the edition_parties join. With no row there, the scoped query reaches nothing at all."
          />
        ) : (
          <table className="w-full border-collapse text-[12px]">
            <thead>
              <tr>
                <th scope="col" className="border-b border-line px-3 py-1.5 text-left font-semibold text-ink-soft">Edition</th>
                <th scope="col" className="border-b border-line px-3 py-1.5 text-left font-semibold text-ink-soft">Tier</th>
                <th scope="col" className="border-b border-line px-3 py-1.5 text-left font-semibold text-ink-soft">Channel</th>
                <th scope="col" className="border-b border-line px-3 py-1.5 text-left font-semibold text-ink-soft">Status</th>
              </tr>
            </thead>
            <tbody>
              {portal.editions.map((edition) => (
                <tr key={String(edition.id)} className="border-b border-line last:border-b-0">
                  <td className="px-3 py-1.5 font-mono text-[11px]">{String(edition.id)}</td>
                  <td className="px-3 py-1.5">{TIER_LABEL[edition.tier]}</td>
                  <td className="px-3 py-1.5 text-ink-soft">{CHANNEL_LABEL[edition.channel]}</td>
                  <td className="px-3 py-1.5">
                    <Badge>{fmt.humanize(edition.status)}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>

      <Panel title="What this portal deliberately does not show">
        <ul className="flex list-disc flex-col gap-1.5 pl-4 text-[12px] leading-5 text-ink-soft">
          <li>No other party&rsquo;s statements, shares or payout states.</li>
          <li>No operator economics: no contribution, no working capital, no portfolio total.</li>
          <li>No ledger, journals or reconciliation — those need <code className="font-mono">ledger.read</code>, which no counterparty role holds.</li>
          <li>
            Nothing that was fetched wider and then narrowed for display. The narrowing happens in
            the repository query, which is the only place it means anything.
          </li>
        </ul>
      </Panel>
    </Page>
  );
}
