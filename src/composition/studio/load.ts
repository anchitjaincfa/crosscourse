/**
 * Loaders: repository reads assembled into the view models the studio renders.
 *
 * Every read here goes through a `Repositories` object built with an
 * `AuthContext`, so tenancy and audience are decided in the repository layer.
 * Nothing on this path filters for display and calls it security — a party who
 * may not reach an edition gets no rows, not a hidden row.
 *
 * Pages stay thin: they call one function from here and render the result.
 */
import type {
  AuthContext,
  Course,
  Edition,
  LocaleMarket,
  Money,
  Opportunity,
  PipelineStage,
  Repositories,
  Reviewer,
  RightsDeclaration,
  SourceAsset,
  AssetClearance,
  VoiceConsent,
} from "@/contracts";
import { PIPELINE_STAGES, TIER_LABEL, asId, type StageKind } from "@/contracts";
import { orderStages, rollupByStage, totalCost, totalStudioHours } from "@/engine/gates/pipeline";
import { STUDIO_AS_OF, buildBoardRow, sortBoardRows, summariseBoard, type StudioBoardRow, type StudioBoardTotals } from "./board";
import { studioComplianceSignoffs } from "./corpus";
import { eligibilityMatrix, type EligibilityMatrix } from "./eligibility";
import { assessQuality, measuredResults, type QualityAssessment } from "./quality";
import { evaluationDate, gateReportFor, studioReadiness, type StudioReadiness } from "./readiness";

const stageOrder = (kind: StageKind): number => PIPELINE_STAGES.indexOf(kind);

/* ------------------------------------------------------------------ board */

export interface StudioBoard {
  readonly rows: readonly StudioBoardRow[];
  readonly totals: StudioBoardTotals;
  /** One representative card per edition, for the Kanban. */
  readonly cards: readonly PipelineStage[];
  readonly asOf: string;
}

export async function loadStudioBoard(
  ctx: AuthContext,
  repos: Repositories,
): Promise<StudioBoard> {
  const [editions, opportunities, courses, markets] = await Promise.all([
    repos.editions.list(ctx),
    repos.opportunities.list(ctx),
    repos.catalog.listCourses(ctx),
    repos.catalog.listMarkets(ctx),
  ]);

  const opportunityById = new Map(opportunities.map((o) => [String(o.id), o]));
  const courseById = new Map(courses.map((c) => [String(c.id), c]));
  const marketByLocale = new Map(markets.map((m) => [m.locale, m]));

  const rows: StudioBoardRow[] = [];
  for (const edition of editions) {
    const opportunity = opportunityById.get(String(edition.opportunityId));
    if (opportunity === undefined) continue; // Unreachable opportunity: not this audience's row.
    const stages = await repos.editions.listStages(ctx, edition.id);
    rows.push(
      buildBoardRow({
        edition,
        opportunity,
        course: courseById.get(String(opportunity.courseId)),
        market: marketByLocale.get(opportunity.locale),
        stages,
      }),
    );
  }

  const sorted = sortBoardRows(rows, stageOrder);
  const cards: PipelineStage[] = [];
  for (const row of sorted) if (row.card !== undefined) cards.push(row.card);

  return { rows: sorted, totals: summariseBoard(sorted), cards, asOf: STUDIO_AS_OF };
}

/* ------------------------------------------------------- edition detail */

export interface StageRollup {
  readonly kind: StageKind;
  readonly studioHours: number;
  readonly cost: Money;
}

export interface EditionStudio {
  readonly row: StudioBoardRow;
  readonly edition: Edition;
  readonly opportunity: Opportunity;
  readonly course: Course | undefined;
  readonly market: LocaleMarket | undefined;
  readonly stages: readonly PipelineStage[];
  readonly rollup: readonly StageRollup[];
  readonly studioHours: number;
  readonly cost: Money;
  readonly rights: readonly RightsDeclaration[];
  readonly clearances: readonly AssetClearance[];
  readonly voiceConsent: VoiceConsent | null;
  readonly sourceAssets: readonly SourceAsset[];
  readonly quality: QualityAssessment;
  readonly readiness: StudioReadiness;
  readonly eligibility: EligibilityMatrix;
  readonly signoffReviewerName: string | undefined;
  readonly asOf: string;
}

/** Null when the edition does not exist FOR THIS AUDIENCE. Both read the same. */
export async function loadEditionStudio(
  ctx: AuthContext,
  repos: Repositories,
  editionId: string,
): Promise<EditionStudio | null> {
  const edition = await repos.editions.get(ctx, asId<"Edition">(editionId));
  if (edition === null) return null;

  const opportunity = await repos.opportunities.get(ctx, edition.opportunityId);
  if (opportunity === null) return null;

  const [course, stages, rights, clearances, voiceConsent, markets] = await Promise.all([
    repos.catalog.getCourse(ctx, String(opportunity.courseId)),
    repos.editions.listStages(ctx, edition.id),
    repos.rights.listDeclarations(ctx, edition.id),
    repos.rights.listClearances(ctx, edition.id),
    repos.rights.getVoiceConsent(ctx, edition.id),
    repos.catalog.listMarkets(ctx),
  ]);

  const sourceAssets =
    course === null ? [] : await repos.catalog.listSourceAssets(ctx, String(course.id));
  const partners = await repos.partners.list(ctx, { locale: opportunity.locale });
  const market = markets.find((m) => m.locale === opportunity.locale);

  /* The scoped repository read (see ./corpus). `listComplianceSignoffs`
     resolves the edition through `editions.get` before returning a row. */
  const signoffs = await studioComplianceSignoffs(ctx, repos).listComplianceSignoffs(
    ctx,
    edition.id,
  );
  const signoff = signoffs[0];

  const ordered = orderStages(stages);
  const row = buildBoardRow({
    edition,
    opportunity,
    course: course ?? undefined,
    market,
    stages: ordered,
  });

  const quality = assessQuality({
    edition,
    course: course ?? undefined,
    market,
    stages: ordered,
    sourceAssets,
    clearances,
    signoff,
    glossary: {},
    translatedSegments: [],
    scannedTexts: scannedTextsFor(opportunity, course, edition, ordered),
  });

  const report = gateReportFor({
    edition,
    opportunity,
    course: course ?? undefined,
    rights,
    voiceConsents: voiceConsent === null ? [] : [voiceConsent],
    sourceAssets,
    clearances,
    partners,
    signoffs,
    evaluatedAt: STUDIO_AS_OF,
    // The market row makes the territory come from `LocaleMarket.country`
    // rather than the locale suffix — the same input the rights surface uses.
    ...(market === undefined ? {} : { market }),
  });

  return {
    row,
    edition,
    opportunity,
    course: course ?? undefined,
    market,
    stages: ordered,
    rollup: rollupByStage(ordered),
    studioHours: totalStudioHours(ordered),
    cost: totalCost(ordered),
    rights,
    clearances,
    voiceConsent,
    sourceAssets,
    quality,
    readiness: studioReadiness({
      report,
      quality: measuredResults(quality),
      unmeasuredCount: quality.unmeasured.length,
      course: course ?? undefined,
    }),
    eligibility: eligibilityMatrix(edition.tier, edition.channel, evaluationDate(STUDIO_AS_OF)),
    signoffReviewerName: signoff?.reviewerName,
    asOf: STUDIO_AS_OF,
  };
}

/**
 * The texts the keyword scan actually reads, each named so its scope is legible
 * on screen. The corpus records no store copy and no finished script, so this is
 * every recorded string this edition owns — and the scan says as much.
 */
function scannedTextsFor(
  opportunity: Opportunity,
  course: Course | null,
  edition: Edition,
  stages: readonly PipelineStage[],
): readonly { readonly id: string; readonly text: string }[] {
  const texts: { id: string; text: string }[] = [
    { id: "edition title", text: opportunity.title },
    { id: "production tier", text: TIER_LABEL[edition.tier] },
  ];
  if (course !== null) {
    texts.push({ id: "source course title", text: course.title });
    texts.push({ id: "source course category", text: course.category });
  }
  for (const stage of stages) {
    if (stage.note !== undefined) texts.push({ id: `stage note: ${stage.kind}`, text: stage.note });
  }
  return texts;
}

/* ------------------------------------------------------------- reviewers */

export interface ReviewerRow {
  readonly reviewer: Reviewer;
  readonly localeName: string;
  /** Editions in this reviewer's locale that this session can actually see. */
  readonly assignments: readonly { readonly editionId: string; readonly title: string; readonly stageStatus: string }[];
  /** Editions this reviewer has a recorded sign-off on. */
  readonly signedEditionIds: readonly string[];
}

export interface ReviewerDirectory {
  readonly rows: readonly ReviewerRow[];
  readonly localesWithoutReviewer: readonly string[];
}

/**
 * The reviewer directory. A DIRECTORY: no messaging, no contracts, no invoicing.
 * Rates and SLAs are declared attributes of a record, not an offer to transact.
 */
export async function loadReviewerDirectory(
  ctx: AuthContext,
  repos: Repositories,
): Promise<ReviewerDirectory> {
  const [reviewers, markets, editions, opportunities] = await Promise.all([
    repos.partners.listReviewers(ctx),
    repos.catalog.listMarkets(ctx),
    repos.editions.list(ctx),
    repos.opportunities.list(ctx),
  ]);

  const opportunityById = new Map(opportunities.map((o) => [String(o.id), o]));
  const marketByLocale = new Map(markets.map((m) => [m.locale, m]));
  const signoffs = await studioComplianceSignoffs(ctx, repos).listComplianceSignoffsFor(
    ctx,
    editions.map((e) => e.id),
  );

  const rows: ReviewerRow[] = [];
  for (const reviewer of reviewers) {
    const assignments: { editionId: string; title: string; stageStatus: string }[] = [];
    for (const edition of editions) {
      const opportunity = opportunityById.get(String(edition.opportunityId));
      if (opportunity === undefined || opportunity.locale !== reviewer.locale) continue;
      const stages = await repos.editions.listStages(ctx, edition.id);
      const review = stages.find((s) => s.kind === "native_review");
      assignments.push({
        editionId: String(edition.id),
        title: opportunity.title,
        stageStatus: review?.status ?? "not_started",
      });
    }
    rows.push({
      reviewer,
      localeName: marketByLocale.get(reviewer.locale)?.displayName ?? reviewer.locale,
      assignments,
      signedEditionIds: signoffs
        .filter((s) => s.reviewerId !== undefined && String(s.reviewerId) === String(reviewer.id))
        .map((s) => String(s.editionId)),
    });
  }

  const covered = new Set(reviewers.map((r) => r.locale));
  const needed = new Set<string>();
  for (const edition of editions) {
    const opportunity = opportunityById.get(String(edition.opportunityId));
    if (opportunity !== undefined && !covered.has(opportunity.locale)) needed.add(opportunity.locale);
  }

  return { rows, localesWithoutReviewer: [...needed].sort() };
}
