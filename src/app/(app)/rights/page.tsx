/**
 * /rights — the rights-provenance map.
 *
 * REVIEWS ARE NOT RIGHTS. A localized edition needs an explicit grant to
 * translate, adapt, dub, use a synthetic voice and likeness, and sublicense to a
 * local co-producer — per territory, per term. This is the screen where an
 * operator finds out they cannot legally make the thing they were about to
 * spend money on.
 *
 * The page is thin by construction: every number comes from
 * `@/composition/rights`, which is the only place readiness is computed.
 */
import Link from "next/link";
import { ScopeLabel } from "@/components/ScopeLabel";
import { EmptyState, Metric, MetricRow, Page, Panel } from "@/components/ui";
import { loadRightsOverview } from "@/composition/rights";
import { getAuthContext } from "@/server/auth/context";
import { RightsOverviewTable } from "./RightsOverviewTable";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Rights · Crosscourse",
  description: "Declared grants, third-party clearance and consent, per territory and term.",
};

export default async function RightsPage() {
  const ctx = await getAuthContext();
  const overview = await loadRightsOverview(ctx);
  const { counts } = overview;

  return (
    <Page
      title="Rights"
      subtitle={
        <>
          Reviews are not rights. Each edition below needs an explicit grant for every right its
          production tier requires — per territory, per term — plus a clearance decision on every
          third-party asset embedded in the source course.
        </>
      }
      breadcrumb={[{ label: "Crosscourse", href: "/" }, { label: "Rights" }]}
      notice={<ScopeLabel kind="rights" />}
      actions={
        <Link
          href="/rights/resync"
          className="rounded border border-line px-2.5 py-1 text-[12px] hover:border-accent hover:text-accent"
        >
          Source-version drift ({counts.drifted})
        </Link>
      }
    >
      <Panel title="Where the workspace stands" note="Counts, not a score. No number here feeds a ranking.">
        <MetricRow>
          <Metric label="Editions" value={counts.total} sublabel="Visible to your role." />
          <Metric
            label="Blocked on rights or clearance"
            value={counts.blocked}
            tone={counts.blocked > 0 ? "bad" : "neutral"}
            sublabel="A required declaration is missing, refused or expired, or an asset has no decision."
          />
          <Metric
            label="Ready"
            value={counts.ready}
            tone={counts.ready > 0 ? "good" : "neutral"}
            sublabel="Every right this tier requires is declared granted, in territory and in term."
          />
          <Metric
            label="Not assessed"
            value={counts.notAssessed}
            sublabel="Prospects. Gates are evaluated at commit only, so this is neither a pass nor a block."
          />
          <Metric
            label="Terms expiring"
            value={counts.expiringSoon}
            tone={counts.expiringSoon > 0 ? "warn" : "neutral"}
            sublabel="Declared terms ending within 90 days, across all editions."
          />
          <Metric
            label="Already expired"
            value={counts.expired}
            tone={counts.expired > 0 ? "bad" : "neutral"}
            sublabel="A grant whose term has ended is expired, whatever the state field says."
          />
        </MetricRow>
      </Panel>

      <Panel
        title="Rights readiness by edition"
        note="Blocked editions sort first. Open one to see the licence-scope matrix and the asset manifest."
        flush
      >
        {overview.rows.length === 0 ? (
          <div className="p-3">
            <EmptyState
              title="No editions are visible here."
              detail="Either this workspace has no editions, or your role reaches none of them. Repository reads are tenant- and audience-scoped; nothing is being hidden by the interface."
            />
          </div>
        ) : (
          <RightsOverviewTable rows={overview.rows} />
        )}
      </Panel>
    </Page>
  );
}
