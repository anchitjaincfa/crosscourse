import type { AuditEntry, AuthContext } from "@/contracts";
import { repositories } from "@/server/repositories";
export interface AuditDeskView { readonly entries: readonly AuditEntry[]; readonly actors: number; readonly areas: number; }
export async function loadAuditDesk(ctx:AuthContext):Promise<AuditDeskView>{const entries=await repositories(ctx).audit.list(ctx,100);return{entries,actors:new Set(entries.map((e)=>e.actor)).size,areas:new Set(entries.map((e)=>e.area)).size};}
