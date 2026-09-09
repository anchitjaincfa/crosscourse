/**
 * View models for the three rights surfaces.
 *
 * The pages are thin: they render what this module returns and add no domain
 * logic of their own. Everything here is serializable — plain objects, strings
 * and the contract types — so a server component can hand it straight to a
 * client component without a function crossing the boundary.
 *
 * SCOPE. These are DECLARATIONS. Nothing here concludes that a licence is
 * valid, that a chain of title is intact, or that anyone may publish.
 */
import {
  CHANNEL_LABEL,
  RIGHT_LABEL,
  TIER_LABEL,
  asId,
  instantDate,
  isoInstant,
  type AuthContext,
  type ComplianceSignoff,
  type Course,
  type Edition,
  type GateResult,
  type ISODate,
  type ISOInstant,
  type LocaleMarket,
  type Opportunity,
} from "@/contracts";
import {
  PROSPECT_NOT_ASSESSED_NOTE,
  clearanceGate,
  rightsGate,
  type GateInput,
} from "@/engine/gates/evaluate";
import { rightsRepositories, signoffsForAuthorizedEditions } from "./data-source";
import {
  DRIFT_MANUAL_RECORD_NOTE,
  buildRightsMatrix,
  expiringCells,
  resolveClearances,
  resolveVoiceConsent,
  rollUpReadiness,
  sourceDrift,
  territoryForLocale,
  type ClearanceRow,
  type RightsCell,
  type RightsReadiness,
  type RightsRow,
  type SourceDrift,
  type VoiceConsentRow,
} from "./readiness";

export { PROSPECT_NOT_ASSESSED_NOTE };

const nowInstant = (): ISOInstant => isoInstant(new Date().toISOString());
const dateOf = (t: ISOInstant): ISODate => instantDate(t);

/* ------------------------------------------------------------- overview */

export interface RightsOverviewRow {
  readonly editionId: string;
  readonly href: string;
  readonly title: string;
  readonly courseTitle: string;
  readonly instructor: string;
  readonly locale: string;
  readonly localeName: string;
  readonly territory: string;
  readonly tier: Edition["tier"];
  readonly tierLabel: string;
  readonly channelLabel: string;
  readonly editionStatus: Edition["status"];
  readonly stage: Opportunity["stage"];
  readonly assessed: boolean;
  readonly readiness: RightsReadiness;
  /** One line naming the cell responsible. Empty when nothing blocks. */
  readonly blockingSummary: string;
  readonly clearanceSummary: string;
  readonly drift: SourceDrift;
}

export interface RightsOverview {
  readonly rows: readonly RightsOverviewRow[];
  readonly evaluatedAt: ISOInstant;
  readonly writable: boolean;
  readonly counts: {
    readonly total: number;
    readonly blocked: number;
    readonly ready: number;
    readonly notAssessed: number;
    readonly expiringSoon: number;
    readonly expired: number;
    readonly drifted: number;
  };
}

/** Row-level gate evidence, computed once and reused by both surfaces. */
interface EditionRightsCore {
  readonly edition: Edition;
  readonly opportunity: Opportunity;
  readonly course: Course;
  readonly market?: LocaleMarket;
  readonly territory: string;
  readonly assessed: boolean;
  readonly matrix: readonly RightsRow[];
  readonly clearances: readonly ClearanceRow[];
  readonly voice: VoiceConsentRow;
  readonly readiness: RightsReadiness;
  readonly gates: readonly GateResult[];
  readonly drift: SourceDrift;
  readonly expiring: readonly RightsCell[];
}

async function loadCore(
  ctx: AuthContext,
  repos: ReturnType<typeof rightsRepositories>,
  edition: Edition,
  opportunity: Opportunity,
  course: Course,
  market: LocaleMarket | undefined,
  evaluatedAt: ISOInstant,
): Promise<EditionRightsCore> {
  const [declarations, clearanceRows, consent, assets] = await Promise.all([
    repos.rights.listDeclarations(ctx, edition.id),
    repos.rights.listClearances(ctx, edition.id),
    repos.rights.getVoiceConsent(ctx, edition.id),
    repos.catalog.listSourceAssets(ctx, course.id),
  ]);

  const territory = territoryForLocale(opportunity.locale, market);
  const on = dateOf(evaluatedAt);
  const matrix = buildRightsMatrix({ tier: edition.tier, territory, on, declarations });
  const clearances = resolveClearances(assets, clearanceRows);
  const voice = resolveVoiceConsent(edition.tier, consent);
  const assessed = opportunity.stage === "committed";

  // The blocking verdict is the ENGINE's, not this module's. Only the gate
  // slices that read rights and clearance data are evaluated here; the other
  // four gates belong to other surfaces and are not second-guessed from a
  // rights screen.
  const gateInput: GateInput = {
    stage: opportunity.stage,
    edition: { id: edition.id, tier: edition.tier, channel: edition.channel },
    course: {
      id: course.id,
      decayClass: course.decayClass,
      regulatedClaims: course.regulatedClaims,
    },
    territory,
    locale: opportunity.locale,
    evaluatedAt,
    rights: declarations,
    voiceConsents: consent ? [consent] : [],
    sourceAssets: assets,
    clearances: clearanceRows,
    partners: [],
    signoffs: [],
    requiredPaybackMonths: 0,
    channelPort: () => undefined,
  };

  const gates: readonly GateResult[] = assessed
    ? [rightsGate(gateInput), clearanceGate(gateInput)]
    : [];

  return {
    edition,
    opportunity,
    course,
    ...(market ? { market } : {}),
    territory,
    assessed,
    matrix,
    clearances,
    voice,
    readiness: rollUpReadiness({ assessed, rows: matrix, clearances, voice }),
    gates,
    drift: sourceDrift(edition.sourceVersion, course.sourceVersion),
    expiring: expiringCells(matrix),
  };
}

function blockingSummary(core: EditionRightsCore): string {
  if (!core.assessed) return "";
  const parts: string[] = [];
  if (core.readiness.blockingRights.length > 0) {
    parts.push(
      `${core.readiness.blockingRights.map((r) => RIGHT_LABEL[r]).join(", ")} not granted for ${core.territory}`,
    );
  }
  if (core.readiness.voiceConsentBlocking) parts.push("voice consent not granted");
  if (core.readiness.blockingAssetIds.length > 0) {
    parts.push(`${core.readiness.blockingAssetIds.length} asset(s) without a clearance decision`);
  }
  return parts.join(" · ");
}

function clearanceSummary(rows: readonly ClearanceRow[]): string {
  if (rows.length === 0) return "No third-party assets recorded";
  const cleared = rows.filter((r) => r.state === "cleared").length;
  const planned = rows.filter((r) => r.state === "planned_replacement").length;
  const open = rows.filter((r) => r.blocking).length;
  const bits = [`${cleared}/${rows.length} cleared`];
  if (planned > 0) bits.push(`${planned} replacement planned`);
  if (open > 0) bits.push(`${open} undecided`);
  return bits.join(" · ");
}

export async function loadRightsOverview(ctx: AuthContext): Promise<RightsOverview> {
  const repos = rightsRepositories(ctx);
  const evaluatedAt = nowInstant();

  const [editions, opportunities, courses, markets] = await Promise.all([
    repos.editions.list(ctx),
    repos.opportunities.list(ctx),
    repos.catalog.listCourses(ctx),
    repos.catalog.listMarkets(ctx),
  ]);

  const opportunityById = new Map(opportunities.map((o) => [String(o.id), o]));
  const courseById = new Map(courses.map((c) => [String(c.id), c]));
  const marketByLocale = new Map(markets.map((m) => [m.locale, m]));

  const cores: EditionRightsCore[] = [];
  for (const edition of editions) {
    const opportunity = opportunityById.get(String(edition.opportunityId));
    if (opportunity === undefined) continue;
    const course = courseById.get(String(opportunity.courseId));
    if (course === undefined) continue;
    cores.push(
      await loadCore(
        ctx,
        repos,
        edition,
        opportunity,
        course,
        marketByLocale.get(opportunity.locale),
        evaluatedAt,
      ),
    );
  }

  const rows = cores.map(
    (core): RightsOverviewRow => ({
      editionId: String(core.edition.id),
      href: `/rights/${encodeURIComponent(String(core.edition.id))}`,
      title: core.opportunity.title,
      courseTitle: core.course.title,
      instructor: core.course.instructor,
      locale: core.opportunity.locale,
      localeName: core.market?.displayName ?? core.opportunity.locale,
      territory: core.territory,
      tier: core.edition.tier,
      tierLabel: TIER_LABEL[core.edition.tier],
      channelLabel: CHANNEL_LABEL[core.edition.channel],
      editionStatus: core.edition.status,
      stage: core.opportunity.stage,
      assessed: core.assessed,
      readiness: core.readiness,
      blockingSummary: blockingSummary(core),
      clearanceSummary: clearanceSummary(core.clearances),
      drift: core.drift,
    }),
  );

  // Blocked first: the blocked edition is the only one an operator can act on.
  const ORDER: Record<RightsReadiness["state"], number> = { blocked: 0, not_assessed: 1, ready: 2 };
  const ordered = [...rows].sort((a, b) => {
    const byState = ORDER[a.readiness.state] - ORDER[b.readiness.state];
    if (byState !== 0) return byState;
    return a.title.localeCompare(b.title);
  });

  return {
    rows: ordered,
    evaluatedAt,
    writable: repos.writable,
    counts: {
      total: ordered.length,
      blocked: ordered.filter((r) => r.readiness.state === "blocked").length,
      ready: ordered.filter((r) => r.readiness.state === "ready").length,
      notAssessed: ordered.filter((r) => r.readiness.state === "not_assessed").length,
      expiringSoon: ordered.reduce((n, r) => n + r.readiness.expiringSoon, 0),
      expired: ordered.reduce((n, r) => n + r.readiness.expired, 0),
      drifted: ordered.filter((r) => r.drift.drifted).length,
    },
  };
}

/* --------------------------------------------------------------- detail */

export interface EditionRightsDetail {
  readonly edition: Edition;
  readonly opportunity: Opportunity;
  readonly course: Course;
  readonly market?: LocaleMarket;
  readonly territory: string;
  readonly assessed: boolean;
  readonly evaluatedAt: ISOInstant;
  readonly evaluatedOn: ISODate;
  readonly matrix: readonly RightsRow[];
  readonly clearances: readonly ClearanceRow[];
  readonly voice: VoiceConsentRow;
  readonly readiness: RightsReadiness;
  readonly gates: readonly GateResult[];
  readonly expiring: readonly RightsCell[];
  readonly drift: SourceDrift;
  readonly signoffs: readonly ComplianceSignoff[];
  readonly territorySignoff?: ComplianceSignoff;
  readonly regulatedClaims: boolean;
  readonly writable: boolean;
}

export async function loadEditionRights(
  ctx: AuthContext,
  editionId: string,
): Promise<EditionRightsDetail | null> {
  const repos = rightsRepositories(ctx);
  const evaluatedAt = nowInstant();

  // Authorization happens here: an edition this caller may not reach comes back
  // as null and nothing below it is loaded.
  const edition = await repos.editions.get(ctx, asId<"Edition">(editionId));
  if (edition === null) return null;

  const opportunity = await repos.opportunities.get(ctx, edition.opportunityId);
  if (opportunity === null) return null;

  const [course, markets] = await Promise.all([
    repos.catalog.getCourse(ctx, String(opportunity.courseId)),
    repos.catalog.listMarkets(ctx),
  ]);
  if (course === null) return null;

  const market = markets.find((m) => m.locale === opportunity.locale);
  const core = await loadCore(ctx, repos, edition, opportunity, course, market, evaluatedAt);
  const signoffs = signoffsForAuthorizedEditions(ctx, [String(edition.id)]);
  const territorySignoff = signoffs.find((s) => s.territory === core.territory);

  return {
    edition: core.edition,
    opportunity: core.opportunity,
    course: core.course,
    ...(core.market ? { market: core.market } : {}),
    territory: core.territory,
    assessed: core.assessed,
    evaluatedAt,
    evaluatedOn: dateOf(evaluatedAt),
    matrix: core.matrix,
    clearances: core.clearances,
    voice: core.voice,
    readiness: core.readiness,
    gates: core.gates,
    expiring: core.expiring,
    drift: core.drift,
    signoffs,
    ...(territorySignoff ? { territorySignoff } : {}),
    regulatedClaims: core.course.regulatedClaims,
    writable: repos.writable,
  };
}

/* ----------------------------------------------------------- source drift */

export interface DriftRow {
  readonly editionId: string;
  readonly href: string;
  readonly title: string;
  readonly courseTitle: string;
  readonly locale: string;
  readonly tierLabel: string;
  readonly editionStatus: Edition["status"];
  readonly stage: Opportunity["stage"];
  readonly drift: SourceDrift;
}

export interface SourceDriftQueue {
  readonly rows: readonly DriftRow[];
  readonly inSyncCount: number;
  readonly note: string;
  readonly writable: boolean;
}

export async function loadSourceDriftQueue(ctx: AuthContext): Promise<SourceDriftQueue> {
  const repos = rightsRepositories(ctx);
  const [editions, opportunities, courses] = await Promise.all([
    repos.editions.list(ctx),
    repos.opportunities.list(ctx),
    repos.catalog.listCourses(ctx),
  ]);
  const opportunityById = new Map(opportunities.map((o) => [String(o.id), o]));
  const courseById = new Map(courses.map((c) => [String(c.id), c]));

  const all: DriftRow[] = [];
  for (const edition of editions) {
    const opportunity = opportunityById.get(String(edition.opportunityId));
    if (opportunity === undefined) continue;
    const course = courseById.get(String(opportunity.courseId));
    if (course === undefined) continue;
    all.push({
      editionId: String(edition.id),
      href: `/rights/${encodeURIComponent(String(edition.id))}`,
      title: opportunity.title,
      courseTitle: course.title,
      locale: opportunity.locale,
      tierLabel: TIER_LABEL[edition.tier],
      editionStatus: edition.status,
      stage: opportunity.stage,
      drift: sourceDrift(edition.sourceVersion, course.sourceVersion),
    });
  }

  const drifted = all.filter((r) => r.drift.drifted).sort((a, b) => a.title.localeCompare(b.title));
  return {
    rows: drifted,
    inSyncCount: all.length - drifted.length,
    note: DRIFT_MANUAL_RECORD_NOTE,
    writable: repos.writable,
  };
}
