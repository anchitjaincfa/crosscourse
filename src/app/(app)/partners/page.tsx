import { ScopeLabel } from "@/components/ScopeLabel";
import { Badge, Metric, MetricRow, Page, Panel, StatusDot, fmt } from "@/components/ui";
import { loadPartnerDesk } from "@/composition/partners";
import { getAuthContext } from "@/server/auth/context";
export const dynamic = "force-dynamic";
export const metadata = { title: "Partners · Crosscourse" };
export default async function PartnersPage() {
 const desk=await loadPartnerDesk(await getAuthContext());
 return <Page title="Partners" subtitle="Declared partner capabilities, payment rails and native-review capacity. Crosscourse shows the evidence; it does not manufacture a match score." breadcrumb={[{label:"Partners"}]} notice={<ScopeLabel kind="simulated" />}>
  <Panel title="Coverage" note="Audience numbers and capabilities are partner declarations, not independently verified performance."><MetricRow>
   <Metric label="Partner records" value={fmt.integer(desk.partners.length)} /><Metric label="Contactable now" value={fmt.integer(desk.contactableCount)} tone="good" /><Metric label="Declared audience" value={fmt.integer(desk.declaredAudience)} sublabel="Not deduplicated across partners." />
  </MetricRow>{desk.uncoveredLocales.length>0&&<p className="mt-4 border-t border-line pt-3 text-[12px] text-warn">Coverage gap: {desk.uncoveredLocales.join(", ")} has no contactable local partner.</p>}</Panel>
  <Panel title="Partner register" note="Visible checklist attributes replace opaque conversion or match scores." flush><div className="overflow-x-auto"><table className="w-full min-w-[900px] border-collapse text-left text-[12px]"><thead><tr className="border-b border-line bg-paper text-[10px] uppercase tracking-wider text-ink-soft"><th className="px-3 py-2">Partner</th><th className="px-3 py-2">Locale</th><th className="px-3 py-2">Roles</th><th className="px-3 py-2">Reachability</th><th className="px-3 py-2 text-right">Declared audience</th><th className="px-3 py-2">Payment rails</th><th className="px-3 py-2">Evidence / disputes</th></tr></thead><tbody>
   {desk.partners.map((p)=><tr key={p.id} className="border-b border-line align-top last:border-0"><td className="px-3 py-2 font-medium">{p.name}<div className="mt-1 text-[11px] text-ink-soft">{p.categoryCredibility.join(" · ")}</div></td><td className="px-3 py-2 tabular-nums">{p.locale}</td><td className="px-3 py-2"><div className="flex flex-wrap gap-1">{p.roles.map((r)=><Badge key={r}>{r.replaceAll("_"," ")}</Badge>)}</div></td><td className="px-3 py-2"><StatusDot tone={p.contactable?"good":"bad"} label={p.contactable?"Contactable":"Unreachable"} /></td><td className="px-3 py-2 text-right tabular-nums">{fmt.integer(p.declaredAudience)}</td><td className="px-3 py-2">{p.paymentRails.join(", ")}</td><td className="px-3 py-2 text-ink-soft">{p.disputeHistoryNote??p.evidence[0]?.note??"Declared intake record"}</td></tr>)}
  </tbody></table></div></Panel>
  <Panel title="Native reviewers" note="Language and subject specialisms remain separate from commercial roles." flush><div className="grid grid-cols-1 gap-px bg-line sm:grid-cols-2 lg:grid-cols-3">{desk.reviewers.map((r)=><div key={r.id} className="bg-panel p-3"><div className="flex items-start justify-between gap-2"><p className="text-[13px] font-semibold">{r.name}</p><Badge tone="accent">{r.locale}</Badge></div><p className="mt-2 text-[12px] text-ink-soft">{r.specialisms.join(" · ")}</p><p className="mt-2 text-[11px] tabular-nums">{fmt.money(r.hourlyRate)} / hour · {r.slaDays} day SLA</p></div>)}</div></Panel>
 </Page>;
}
