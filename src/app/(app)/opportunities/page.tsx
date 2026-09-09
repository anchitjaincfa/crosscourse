/**
 * /opportunities — the desk. The product's front door.
 *
 * This page is deliberately thin: it resolves the request's `AuthContext`, asks
 * `src/composition/opportunity` for a view model, and renders it. It computes
 * no number of its own, and it never imports `src/engine` — the boundary guard
 * would reject it, and more importantly two surfaces computing one figure two
 * ways is the failure this architecture exists to prevent.
 */
import { ScopeLabel } from "@/components/ScopeLabel";
import { EmptyState, Page, Panel, fmt } from "@/components/ui";
import { loadOpportunityDesk } from "@/composition/opportunity";
import { getAuthContext } from "@/server/auth/context";
import { OpportunityTable } from "./OpportunityTable";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Opportunities · Crosscourse",
};

export default async function OpportunitiesPage() {
  const ctx = await getAuthContext();
  const desk = await loadOpportunityDesk(ctx);

  return (
    <Page
      title="Opportunity desk"
      subtitle="Every course × locale candidate in the workspace, with the three numbers that decide it and the gates that can stop it."
      breadcrumb={[{ label: "Crosscourse", href: "/" }, { label: "Opportunities" }]}
      notice={
        <>
          <ScopeLabel kind="simulated" />
          <ScopeLabel kind="forecast" />
        </>
      }
    >
      <Panel
        title="How this table is ranked"
        note={`Forecast as of ${fmt.date(desk.asOf)} · ${fmt.integer(desk.draws)} draws · seed ${desk.seed}`}
      >
        <ul className="flex flex-col gap-1.5 text-[12px] leading-5 text-ink-soft">
          <li>{desk.mixedRankingNote}</li>
          <li>{desk.triadNote}</li>
          {desk.unassembledCount > 0 && (
            <li>
              <span className="font-medium text-warn">
                {desk.unassembledCount} opportunit{desk.unassembledCount === 1 ? "y" : "ies"} in
                storage could not be assembled and {desk.unassembledCount === 1 ? "is" : "are"} not
                in the table below.
              </span>{" "}
              {desk.unassembledNote}
            </li>
          )}
          {desk.lossMakingCount > 0 && desk.lossMakingCount === desk.pricedCount && (
            <li>
              <span className="font-medium text-ink">
                All {desk.pricedCount} priced opportunit{desk.pricedCount === 1 ? "y is" : "ies are"}{" "}
                loss-making.
              </span>{" "}
              {desk.lossMakingNote}
            </li>
          )}
          {desk.unpricedCount > 0 && (
            <li>
              <span className="font-medium text-ink">
                {desk.unpricedCount} of {desk.rows.length} opportunities are NOT PRICED.
              </span>{" "}
              Quoting fails closed: the rule file on this branch carries one settlement schedule
              (Hotmart, a US producer selling to a Brazilian buyer in USD by card), so every other
              buyer country has no rule and gets a refusal instead of a number borrowed from
              Brazil. Open a row to see the exact dimensions that are missing.
            </li>
          )}
        </ul>
      </Panel>

      {!desk.authorized ? (
        <Panel title="Not your surface">
          <EmptyState title="No opportunities are readable by this role" detail={desk.notAuthorizedNote} />
        </Panel>
      ) : desk.rows.length === 0 ? (
        <Panel title="Pipeline">
          <EmptyState
            title="No opportunities in this workspace"
            detail="The corpus loaded but returned no opportunity rows. That is an empty dataset, not a failed load."
          />
        </Panel>
      ) : (
        <Panel title="Pipeline" flush>
          <OpportunityTable rows={desk.rows} />
        </Panel>
      )}
    </Page>
  );
}
