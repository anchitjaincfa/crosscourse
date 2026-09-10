import type { AuthContext, Money } from "@/contracts";
import { money } from "@/contracts";
import { FUNNEL_INPUTS } from "@/corpus";
import { allocate, type AllocationCandidate, type AllocationResult } from "@/engine/gates/allocation";
import { loadOpportunityDesk } from "@/composition/opportunity";
export interface AllocationDeskView { readonly result: AllocationResult; readonly candidates: readonly AllocationCandidate[]; readonly budget: Money; readonly studioHours: number; readonly excludedUnpriced: number; }
export async function loadAllocationDesk(ctx: AuthContext): Promise<AllocationDeskView> {
 const desk=await loadOpportunityDesk(ctx);
 const candidates=desk.rows.filter((r)=>r.rankingValue!==null&&r.peakWorkingCapitalP90!==null).slice(0,12).map((r)=>({id:r.id,label:r.title,locale:r.locale,category:r.category,cost:r.peakWorkingCapitalP90!,studioHours:FUNNEL_INPUTS[r.id]?.studioHours??0,value:r.rankingValue!}));
 const budget=money(5_000_000),studioHours=800;
 return {result:allocate(candidates,{budget,studioHours}),candidates,budget,studioHours,excludedUnpriced:desk.rows.length-candidates.length};
}
