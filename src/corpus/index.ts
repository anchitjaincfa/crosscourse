/**
 * Crosscourse corpus — the immutable, versioned, simulated fixture set.
 *
 * Everything in `src/corpus` is SYNTHETIC. No catalogue was scraped, no
 * platform account was connected, no person is real. Every record carries
 * `Provenance` of kind `declared` or `default`; `observed` is never used here
 * and `validateCorpus()` rejects it, because a fixture cannot have observed
 * anything.
 *
 * The corpus depends only on `@/contracts`. It has no engine, no I/O and no
 * randomness that is not seeded and reproducible.
 */
import { z } from "zod";
import {
  CORPUS_VERSION,
  DECAY_HALF_LIFE_MONTHS,
  EVIDENCE_GRADES,
  PIPELINE_STAGES,
} from "@/contracts";
import {
  zImportRow,
  zIsoDate,
  zIsoInstant,
  zMoney,
  zPpm,
  zProductionTier,
  zProvenance,
  zRightKind,
  zUncertainInput,
} from "@/contracts/schemas";

export { CORPUS_VERSION };

export * from "./provenance";
export * from "./courses";
export * from "./source-assets";
export * from "./markets";
export * from "./partners";
export * from "./opportunities";
export * from "./rights";
export * from "./compliance";
export * from "./assumptions";
export * from "./sales-history";

import { COURSES } from "./courses";
import { SOURCE_ASSETS } from "./source-assets";
import { MARKETS } from "./markets";
import { PARTNERS, REVIEWERS } from "./partners";
import {
  EDITIONS,
  OFFER_OWNERSHIP,
  OPPORTUNITIES,
  PIPELINE_STAGE_ROWS,
} from "./opportunities";
import { ASSET_CLEARANCES, RIGHTS_DECLARATIONS, VOICE_CONSENTS } from "./rights";
import { COMPLIANCE_SIGNOFFS } from "./compliance";
import { ASSUMPTION_SETS, COST_INPUTS, FUNNEL_INPUTS } from "./assumptions";
import { SALES_HISTORY, DUPLICATE_ROWS } from "./sales-history";

/* ------------------------------------------------------------- validation */

/**
 * Runtime shapes for the corpus records.
 *
 * These COMPOSE the primitives in `@/contracts/schemas`; they never redefine a
 * domain enum. Where the contracts expose a runtime list (production tiers,
 * right kinds, pipeline stages, evidence grades) it is used directly. Where a
 * union exists only in the type system (`SourcePlatform`, `SourceAsset.kind`,
 * `RightsState`, ...) the compiler already owns it, so the runtime check
 * validates structure rather than restating the members — restating them is
 * exactly the enum drift the agent contract forbids.
 */
const zNonEmpty = z.string().min(1);
const zDecayClass = z.enum(
  Object.keys(DECAY_HALF_LIFE_MONTHS) as unknown as [string, ...string[]],
);
const zGrade = z.enum(EVIDENCE_GRADES as unknown as [string, ...string[]]);
const zStage = z.enum(PIPELINE_STAGES as unknown as [string, ...string[]]);

/** Nothing in a simulated corpus may claim to have been observed. */
const zCorpusProvenance = zProvenance.refine(
  (p) => p.kind !== "observed",
  "the corpus is simulated: provenance kind 'observed' is not permitted",
);

const zCourse = z.object({
  id: zNonEmpty,
  title: zNonEmpty,
  instructor: zNonEmpty,
  sourcePlatform: zNonEmpty,
  sourceVersion: zNonEmpty,
  category: zNonEmpty,
  decayClass: zDecayClass,
  runtimeMinutes: z.number().int().positive(),
  lectureCount: z.number().int().positive(),
  reviewCount: z.number().int().nonnegative(),
  rating: z.number().min(0).max(5),
  listPrice: zMoney,
  existingLocales: z.array(zNonEmpty),
  thinLocales: z.array(zNonEmpty),
  regulatedClaims: z.boolean(),
  provenance: zCorpusProvenance,
});

const zSourceAsset = z.object({
  id: zNonEmpty,
  courseId: zNonEmpty,
  kind: zNonEmpty,
  description: zNonEmpty,
  sublicensable: z.enum(["yes", "no", "unknown"]),
});

const zLocaleMarket = z.object({
  locale: zNonEmpty,
  displayName: zNonEmpty,
  language: zNonEmpty,
  country: z.string().length(2),
  currency: z.string().length(3),
  expansionFactor: z.number().positive(),
  learnerPopulation: z.number().int().positive(),
  ppIndex: z.number().positive(),
  searchDemandIndex: z.number().positive(),
  demandTrendPpm: zPpm,
  nativeCompetitorCount: z.number().int().nonnegative(),
  paymentMethods: z.array(zNonEmpty).min(1),
  provenance: zCorpusProvenance,
});

const zPartner = z.object({
  id: zNonEmpty,
  tenantId: zNonEmpty,
  name: zNonEmpty,
  locale: zNonEmpty,
  roles: z.array(zNonEmpty).min(1),
  contactable: z.boolean(),
  declaredAudience: z.number().int().nonnegative(),
  categoryCredibility: z.array(zNonEmpty),
  paymentRails: z.array(zNonEmpty).min(1),
  disputeHistoryNote: z.string().optional(),
  evidence: z.array(zCorpusProvenance).min(1),
});

const zReviewer = z.object({
  id: zNonEmpty,
  tenantId: zNonEmpty,
  name: zNonEmpty,
  locale: zNonEmpty,
  specialisms: z.array(zNonEmpty).min(1),
  hourlyRate: zMoney,
  slaDays: z.number().int().positive(),
});

const zOpportunity = z.object({
  id: zNonEmpty,
  tenantId: zNonEmpty,
  courseId: zNonEmpty,
  locale: zNonEmpty,
  stage: z.enum(["prospect", "committed", "archived"]),
  assumptionSetId: zNonEmpty,
  title: zNonEmpty,
  createdAt: zIsoInstant,
  committedAt: zIsoInstant.optional(),
  archivedReason: z.string().optional(),
});

const zEdition = z.object({
  id: zNonEmpty,
  tenantId: zNonEmpty,
  opportunityId: zNonEmpty,
  tier: zProductionTier,
  channel: zNonEmpty,
  sourceVersion: zNonEmpty,
  status: zNonEmpty,
  launchedOn: zIsoDate.optional(),
});

const zPipelineStage = z.object({
  id: zNonEmpty,
  tenantId: zNonEmpty,
  editionId: zNonEmpty,
  kind: zStage,
  status: z.enum(["not_started", "in_progress", "blocked", "done"]),
  ownerName: z.string().optional(),
  studioHours: z.number().nonnegative(),
  cost: zMoney,
  slaDays: z.number().int().nonnegative(),
  startedAt: zIsoInstant.optional(),
  completedAt: zIsoInstant.optional(),
  note: z.string().optional(),
});

const zAttachment = z.object({
  label: zNonEmpty,
  externalUrl: zNonEmpty,
  sha256: z.string().optional(),
  recordedAt: zIsoInstant,
});

const zRightsDeclaration = z.object({
  id: zNonEmpty,
  tenantId: zNonEmpty,
  editionId: zNonEmpty,
  right: zRightKind,
  territory: z.string().min(2),
  termFrom: zIsoDate,
  termTo: zIsoDate,
  exclusive: z.boolean(),
  state: z.enum(["not_requested", "requested", "granted", "refused", "expired"]),
  provenance: zCorpusProvenance,
  attachment: zAttachment.optional(),
});

const zAssetClearance = z.object({
  id: zNonEmpty,
  tenantId: zNonEmpty,
  editionId: zNonEmpty,
  sourceAssetId: zNonEmpty,
  status: z.enum(["cleared", "replace", "missing"]),
  replacementPlan: z.string().optional(),
  provenance: zCorpusProvenance,
});

const zVoiceConsent = z.object({
  id: zNonEmpty,
  tenantId: zNonEmpty,
  editionId: zNonEmpty,
  subjectName: zNonEmpty,
  state: z.enum(["not_requested", "requested", "granted", "refused"]),
  scopeNote: zNonEmpty,
  provenance: zCorpusProvenance,
  attachment: zAttachment.optional(),
});

/**
 * A sign-off with an unnamed reviewer is not a sign-off, so the reviewer name
 * is checked as non-empty AFTER trimming — the compliance gate trims too, and a
 * row of spaces must fail here rather than silently pass a gate.
 */
const zComplianceSignoff = z.object({
  id: zNonEmpty,
  tenantId: zNonEmpty,
  editionId: zNonEmpty,
  reviewerName: z.string().refine((v) => v.trim() !== "", "an anonymous sign-off is not a sign-off"),
  reviewerId: z.string().optional(),
  territory: z.string().min(2),
  signedAt: zIsoInstant,
  note: z.string().optional(),
});

const zOfferOwnership = z.object({
  editionId: zNonEmpty,
  producerOfRecord: zNonEmpty,
  checkoutOwner: zNonEmpty,
  attributionOwner: zNonEmpty,
  couponOwner: zNonEmpty,
  pixelOwner: zNonEmpty,
  learnerSupportOwner: zNonEmpty,
  instructorQaOwner: zNonEmpty,
  refundHandler: zNonEmpty,
});

const zAssumptionSet = z.object({
  id: zNonEmpty,
  tenantId: zNonEmpty,
  name: zNonEmpty,
  version: z.number().int().positive(),
  createdAt: zIsoInstant,
  inputs: z.array(zUncertainInput).min(1),
  notes: z.string().optional(),
});

const zCostInputs = z.object({
  diligence: zMoney,
  minimumGuarantee: zMoney,
  setup: zMoney,
  productionLines: z
    .array(
      z.object({
        code: zNonEmpty,
        label: zNonEmpty,
        quantity: z.number().positive(),
        unitRate: zMoney,
      }),
    )
    .min(1),
  qaHours: z.number().nonnegative(),
  qaHourlyRate: zMoney,
  assetReplacement: zMoney,
  monthlyMarketingSpend: zMoney,
  supportCostPerLearner: zMoney,
  monthlyOps: zMoney,
  monthlyRefresh: zMoney,
});

const zFunnelInputs = z.object({
  monthlyOwnedVisits: z.number().int().nonnegative(),
  listPrice: zMoney,
  studioHours: z.number().nonnegative(),
});

/** Grades must actually vary, or the "evidence widens intervals" story is fiction. */
function assertGradesVary(): void {
  const seen = new Set<string>();
  for (const s of ASSUMPTION_SETS) for (const i of s.inputs) seen.add(i.grade);
  const parsed = [...seen].map((g) => zGrade.parse(g));
  if (parsed.length < 3) {
    throw new Error(
      `corpus invalid: assumption inputs use only ${parsed.length} distinct evidence grade(s); ` +
        "at least three are required for the interval-widening mechanic to be visible",
    );
  }
}

interface Checked {
  readonly label: string;
  readonly rows: readonly unknown[];
  readonly schema: z.ZodType;
}

/**
 * Parse EVERY record through zod and throw on the first failure, naming the
 * collection and the index. A corpus that only typechecks is not validated:
 * types vanish at runtime and this file is the boundary the rest of the product
 * trusts.
 */
export function validateCorpus(): void {
  const checks: readonly Checked[] = [
    { label: "COURSES", rows: COURSES, schema: zCourse },
    { label: "SOURCE_ASSETS", rows: SOURCE_ASSETS, schema: zSourceAsset },
    { label: "MARKETS", rows: MARKETS, schema: zLocaleMarket },
    { label: "PARTNERS", rows: PARTNERS, schema: zPartner },
    { label: "REVIEWERS", rows: REVIEWERS, schema: zReviewer },
    { label: "OPPORTUNITIES", rows: OPPORTUNITIES, schema: zOpportunity },
    { label: "EDITIONS", rows: EDITIONS, schema: zEdition },
    { label: "PIPELINE_STAGE_ROWS", rows: PIPELINE_STAGE_ROWS, schema: zPipelineStage },
    { label: "OFFER_OWNERSHIP", rows: OFFER_OWNERSHIP, schema: zOfferOwnership },
    { label: "RIGHTS_DECLARATIONS", rows: RIGHTS_DECLARATIONS, schema: zRightsDeclaration },
    { label: "ASSET_CLEARANCES", rows: ASSET_CLEARANCES, schema: zAssetClearance },
    { label: "VOICE_CONSENTS", rows: VOICE_CONSENTS, schema: zVoiceConsent },
    { label: "COMPLIANCE_SIGNOFFS", rows: COMPLIANCE_SIGNOFFS, schema: zComplianceSignoff },
    { label: "ASSUMPTION_SETS", rows: ASSUMPTION_SETS, schema: zAssumptionSet },
    { label: "COST_INPUTS", rows: Object.values(COST_INPUTS), schema: zCostInputs },
    { label: "FUNNEL_INPUTS", rows: Object.values(FUNNEL_INPUTS), schema: zFunnelInputs },
    { label: "SALES_HISTORY", rows: SALES_HISTORY, schema: zImportRow },
    { label: "DUPLICATE_ROWS", rows: DUPLICATE_ROWS, schema: zImportRow },
  ];

  for (const check of checks) {
    for (let i = 0; i < check.rows.length; i += 1) {
      const result = check.schema.safeParse(check.rows[i]);
      if (!result.success) {
        throw new Error(
          `corpus invalid: ${check.label}[${i}] failed validation — ` +
            JSON.stringify(result.error.issues),
        );
      }
    }
  }

  assertGradesVary();
}

/* ------------------------------------------------------------------ stats */

export interface CorpusStats {
  readonly corpusVersion: string;
  readonly courses: number;
  readonly sourceAssets: number;
  readonly nonSublicensableAssets: number;
  readonly markets: number;
  readonly partners: number;
  readonly contactablePartners: number;
  readonly localesWithoutContactablePartner: readonly string[];
  readonly reviewers: number;
  readonly opportunities: number;
  readonly opportunitiesByStage: Readonly<Record<string, number>>;
  readonly editions: number;
  readonly pipelineStages: number;
  readonly rightsDeclarations: number;
  readonly assetClearances: number;
  readonly voiceConsents: number;
  readonly complianceSignoffs: number;
  readonly assumptionSets: number;
  readonly salesRows: number;
  readonly duplicateRows: number;
}

export function corpusStats(): CorpusStats {
  const byStage: Record<string, number> = {};
  for (const o of OPPORTUNITIES) byStage[o.stage] = (byStage[o.stage] ?? 0) + 1;

  const contactableLocales = new Set(PARTNERS.filter((p) => p.contactable).map((p) => p.locale));

  return Object.freeze({
    corpusVersion: CORPUS_VERSION,
    courses: COURSES.length,
    sourceAssets: SOURCE_ASSETS.length,
    nonSublicensableAssets: SOURCE_ASSETS.filter((a) => a.sublicensable === "no").length,
    markets: MARKETS.length,
    partners: PARTNERS.length,
    contactablePartners: PARTNERS.filter((p) => p.contactable).length,
    localesWithoutContactablePartner: Object.freeze(
      MARKETS.map((m) => m.locale).filter((l) => !contactableLocales.has(l)),
    ),
    reviewers: REVIEWERS.length,
    opportunities: OPPORTUNITIES.length,
    opportunitiesByStage: Object.freeze(byStage),
    editions: EDITIONS.length,
    pipelineStages: PIPELINE_STAGE_ROWS.length,
    rightsDeclarations: RIGHTS_DECLARATIONS.length,
    assetClearances: ASSET_CLEARANCES.length,
    voiceConsents: VOICE_CONSENTS.length,
    complianceSignoffs: COMPLIANCE_SIGNOFFS.length,
    assumptionSets: ASSUMPTION_SETS.length,
    salesRows: SALES_HISTORY.length,
    duplicateRows: DUPLICATE_ROWS.length,
  });
}
