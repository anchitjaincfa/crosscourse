/**
 * THE ONE WAY TO BUILD `GateInput` FROM STORAGE.
 *
 * WHY THIS FILE EXISTS. Two Wave-2 surfaces independently assembled the input
 * to `evaluateGates`. They derived the territory differently (the rights layer
 * from the `LocaleMarket` row, the studio layer from the locale suffix), they
 * sourced the payback window differently (a declared twelve months on one side,
 * a hard `0` on the other) and they read compliance sign-offs from two separate
 * `@/corpus` imports. Every one of those compiled, and each side's own tests
 * passed. Wired together, `/rights/<id>` and `/studio/<id>` could report
 * DIFFERENT GATE VERDICTS FOR THE SAME EDITION — a value-level disagreement
 * that no type could catch.
 *
 * The fix is not a shared type. It is a shared FUNCTION: one construction,
 * called by both surfaces, pinned by `gate-input.test.ts`, which evaluates the
 * gates through both callers' patterns and asserts the reports are identical.
 *
 * THE THREE SETTLED DECISIONS
 *
 *  1. TERRITORY. `territoryForLocale(locale, market)`. The `LocaleMarket.country`
 *     row is authoritative when one exists; the locale's region subtag is the
 *     fallback; a locale with no region falls back to itself, uppercased, so a
 *     missing market row narrows nothing (it never becomes a wildcard). This is
 *     the rights layer's derivation, which is strictly better informed than the
 *     studio's locale-only one, and the studio's `territoryOfLocale` now calls
 *     it with no market row.
 *
 *  2. PAYBACK MONTHS. `DEFAULT_REQUIRED_PAYBACK_MONTHS = 12`, the studio's
 *     declared twelve-month contribution horizon. A DECLARED window, not a
 *     computed one: no repository method exposes a per-edition payback figure
 *     and no forecast snapshot is on file for these editions, so the honest
 *     answer is a stated assumption that the surface prints. It is the single
 *     source from now on — the rights surface's old `0` silently passed the
 *     shelf-life gate for every edition, which is why a shared default matters
 *     even for a caller that only renders two of the six gates.
 *
 *  3. SIGN-OFFS. `complianceSignoffs(ctx).listComplianceSignoffs(editionId)`,
 *     the scoped repository read — never `@/corpus`.
 *
 * Everything else comes through the ordinary `Repositories` methods, so tenancy
 * and audience are decided in `ScopedTransport` exactly as for any other read.
 */
import type {
  AuthContext,
  AssetClearance,
  ComplianceSignoff,
  Course,
  Edition,
  EditionId,
  ISOInstant,
  LocaleMarket,
  Opportunity,
  Partner,
  Repositories,
  RightsDeclaration,
  SourceAsset,
  VoiceConsent,
} from "@/contracts";
import { asId, isoInstant } from "@/contracts";
import type { ChannelEligibilityPort, GateInput } from "@/engine/gates/evaluate";
import type { CorpusProvider } from "../corpus-provider";
import { complianceSignoffs, repositories } from "../repositories";
import { composeGateInput } from "./gate-input-core";

/**
 * Everything pure lives in `./gate-input-core` so it can be imported without a
 * storage dependency; it is all re-exported here, so `@/server/queries/gate-input`
 * remains the one name a caller needs to know.
 */
export * from "./gate-input-core";

/* -------------------------------------------------------------------- the query */

export interface GateInputOptions {
  /**
   * A `Repositories` the caller already built. Both composition layers compose
   * their own read-only set over an explicitly passed corpus, so they pass it
   * here rather than have this query build a second one.
   */
  readonly repos?: Repositories;
  /** The corpus the sign-off reader serves rows from, when not injected globally. */
  readonly corpus?: CorpusProvider;
  /** Defaults to now. Pinned by every caller that renders an "as of" line. */
  readonly evaluatedAt?: ISOInstant;
  readonly requiredPaybackMonths?: number;
  readonly channelPort?: ChannelEligibilityPort;
}

/**
 * Everything the query resolved, so a surface that needs the rows as well as the
 * gate verdict does not read them a second time (and cannot read them a second,
 * differently-scoped way).
 */
export interface GateInputResolution {
  readonly input: GateInput;
  readonly edition: Edition;
  readonly opportunity: Opportunity;
  readonly course: Course;
  readonly market: LocaleMarket | undefined;
  readonly territory: string;
  readonly evaluatedAt: ISOInstant;
  readonly declarations: readonly RightsDeclaration[];
  readonly clearances: readonly AssetClearance[];
  readonly voiceConsent: VoiceConsent | null;
  readonly sourceAssets: readonly SourceAsset[];
  readonly partners: readonly Partner[];
  readonly signoffs: readonly ComplianceSignoff[];
}

/**
 * Resolve one edition into a `GateInput`, entirely through scoped repository
 * reads.
 *
 * Returns null when this caller cannot reach the edition, its opportunity or
 * its course. Null is not "blocked" and not "passing": the gates were never
 * assessed, and the caller renders whatever it renders for an unreachable row.
 * Nothing here guesses a decay class or a stage to keep the pipeline moving —
 * an invented input produces a confident wrong verdict.
 */
export async function resolveGateInput(
  ctx: AuthContext,
  editionId: EditionId | string,
  options: GateInputOptions = {},
): Promise<GateInputResolution | null> {
  const repos = options.repos ?? repositories(ctx);
  const signoffReader = complianceSignoffs(ctx, {
    repos,
    ...(options.corpus === undefined ? {} : { corpus: options.corpus }),
  });
  const id = asId<"Edition">(String(editionId));
  const evaluatedAt = options.evaluatedAt ?? isoInstant(new Date().toISOString());

  // Authorization happens HERE, once. Everything below hangs off an edition the
  // repository already returned for this AuthContext.
  const edition = await repos.editions.get(ctx, id);
  if (edition === null) return null;

  const opportunity = await repos.opportunities.get(ctx, edition.opportunityId);
  if (opportunity === null) return null;

  const [course, markets, declarations, clearances, voiceConsent, partners, signoffs] =
    await Promise.all([
      repos.catalog.getCourse(ctx, String(opportunity.courseId)),
      repos.catalog.listMarkets(ctx),
      repos.rights.listDeclarations(ctx, edition.id),
      repos.rights.listClearances(ctx, edition.id),
      repos.rights.getVoiceConsent(ctx, edition.id),
      repos.partners.list(ctx, { locale: opportunity.locale }),
      signoffReader.listComplianceSignoffs(ctx, edition.id),
    ]);
  if (course === null) return null;

  const sourceAssets = await repos.catalog.listSourceAssets(ctx, String(course.id));
  const market = markets.find((m) => m.locale === opportunity.locale);

  const input = composeGateInput({
    edition,
    opportunity,
    course,
    ...(market === undefined ? {} : { market }),
    evaluatedAt,
    rights: declarations,
    voiceConsents: voiceConsent === null ? [] : [voiceConsent],
    sourceAssets,
    clearances,
    partners,
    signoffs,
    ...(options.requiredPaybackMonths === undefined
      ? {}
      : { requiredPaybackMonths: options.requiredPaybackMonths }),
    ...(options.channelPort === undefined ? {} : { channelPort: options.channelPort }),
  });

  return {
    input,
    edition,
    opportunity,
    course,
    market,
    territory: input.territory,
    evaluatedAt,
    declarations,
    clearances,
    voiceConsent,
    sourceAssets,
    partners,
    signoffs,
  };
}

/**
 * The narrow form named in the integration brief: just the `GateInput`, or null
 * when the edition is not reachable. `resolveGateInput` is the same call with
 * the resolved rows attached, for a surface that needs them too.
 */
export async function gateInputFor(
  ctx: AuthContext,
  editionId: EditionId | string,
  options: GateInputOptions = {},
): Promise<GateInput | null> {
  const resolved = await resolveGateInput(ctx, editionId, options);
  return resolved === null ? null : resolved.input;
}
