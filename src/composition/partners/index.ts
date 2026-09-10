import type { AuthContext, Partner, Reviewer } from "@/contracts";
import { repositories } from "@/server/repositories";
export interface PartnerDeskView { readonly partners: readonly Partner[]; readonly reviewers: readonly Reviewer[]; readonly contactableCount: number; readonly uncoveredLocales: readonly string[]; readonly declaredAudience: number; }
export async function loadPartnerDesk(ctx: AuthContext): Promise<PartnerDeskView> {
  const repos = repositories(ctx);
  const [partners, reviewers, markets] = await Promise.all([repos.partners.list(ctx), repos.partners.listReviewers(ctx), repos.catalog.listMarkets(ctx)]);
  const covered = new Set(partners.filter((p) => p.contactable).map((p) => p.locale));
  return {
    partners: [...partners].sort((a,b) => a.locale.localeCompare(b.locale) || b.declaredAudience-a.declaredAudience),
    reviewers: [...reviewers].sort((a,b) => a.locale.localeCompare(b.locale) || a.name.localeCompare(b.name)),
    contactableCount: partners.filter((p) => p.contactable).length,
    uncoveredLocales: markets.map((m) => m.locale).filter((locale) => !covered.has(locale)).sort(),
    declaredAudience: partners.reduce((sum,p) => sum+p.declaredAudience,0),
  };
}
