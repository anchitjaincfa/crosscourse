/**
 * Crosscourse corpus — opportunities, editions, pipeline and offer ownership.
 *
 * The two-stage pipeline is load-bearing. A `prospect` has NOT secured rights:
 * gates are not evaluated, diligence cost is incurred either way, and ranking
 * uses expected contribution. A `committed` opportunity has rights secured, so
 * every gate must pass before it may launch.
 *
 * DEVIATION FROM THE BRIEF, stated openly: the brief asked for roughly five
 * committed opportunities. This corpus has EIGHT. Six distinct gate-block
 * scenarios, one all-pass canonical edition, and a second launched edition with
 * its own sales history cannot be expressed in five committed rows without
 * making one edition fail three gates at once, which would make the gate
 * fixtures useless for testing gates independently.
 *
 * Committed edition -> intended gate outcome:
 *   edn_negotiation_pt_br_v1      ALL SIX PASS  (canonical)
 *   edn_b2b_sales_es_es_v1        ALL SIX PASS  (second launched edition)
 *   edn_sql_analytics_es_mx_v1    rights      — synthetic voice not granted
 *   edn_paid_ads_id_id_v1         clearance   — an asset has no decision
 *   edn_pm_fundamentals_tr_tr_v1  channel     — ai_dub into udemy_subscriptions
 *   edn_personal_finance_hi_in_v1 compliance  — regulated claims unsigned
 *   edn_ux_research_ja_jp_v1      partner     — no partner row in ja-JP at all
 *   edn_gridpilot_de_de_v1        shelf_life  — 2024 SaaS tool, fast decay
 */
import type {
  AssumptionSetId,
  Edition,
  EditionId,
  OfferOwnership,
  Opportunity,
  OpportunityId,
} from "@/contracts";
import type { PipelineStage, StageKind } from "@/contracts";
import { PIPELINE_STAGES, asId, isoDate, isoInstant, money } from "@/contracts";
import { TENANT_ID } from "./partners";

const oid = (v: string): OpportunityId => asId<"Opportunity">(v);
const eid = (v: string): EditionId => asId<"Edition">(v);
const aid = (v: string): AssumptionSetId => asId<"AssumptionSet">(v);

export const CANONICAL_OPPORTUNITY_ID: OpportunityId = oid("opp_negotiation_pt_br");
export const CANONICAL_EDITION_ID: EditionId = eid("edn_negotiation_pt_br_v1");

export const ASSUMPTION_SET_IDS = Object.freeze({
  conservative: aid("asm_conservative"),
  base: aid("asm_base"),
  optimistic: aid("asm_optimistic"),
});

export const OPPORTUNITIES: readonly Opportunity[] = Object.freeze<Opportunity[]>([
  /* ------------------------------------------------------ committed (8) */
  {
    id: CANONICAL_OPPORTUNITY_ID,
    tenantId: TENANT_ID,
    courseId: asId<"Course">("crs_negotiation_essentials"),
    locale: "pt-BR",
    stage: "committed",
    assumptionSetId: ASSUMPTION_SET_IDS.base,
    title: "Negotiation Essentials — Brazilian Portuguese",
    createdAt: isoInstant("2025-04-11T09:20:00.000Z"),
    committedAt: isoInstant("2025-05-30T15:05:00.000Z"),
  },
  {
    id: oid("opp_b2b_sales_es_es"),
    tenantId: TENANT_ID,
    courseId: asId<"Course">("crs_b2b_sales"),
    locale: "es-ES",
    stage: "committed",
    assumptionSetId: ASSUMPTION_SET_IDS.base,
    title: "B2B Sales Conversations — European Spanish",
    createdAt: isoInstant("2025-05-02T11:00:00.000Z"),
    committedAt: isoInstant("2025-07-14T10:30:00.000Z"),
  },
  {
    id: oid("opp_sql_analytics_es_mx"),
    tenantId: TENANT_ID,
    courseId: asId<"Course">("crs_sql_analytics"),
    locale: "es-MX",
    stage: "committed",
    assumptionSetId: ASSUMPTION_SET_IDS.base,
    title: "SQL for Practical Analytics — Mexican Spanish",
    createdAt: isoInstant("2026-01-19T13:45:00.000Z"),
    committedAt: isoInstant("2026-03-06T09:10:00.000Z"),
  },
  {
    id: oid("opp_paid_ads_id_id"),
    tenantId: TENANT_ID,
    courseId: asId<"Course">("crs_paid_ads_playbook"),
    locale: "id-ID",
    stage: "committed",
    assumptionSetId: ASSUMPTION_SET_IDS.conservative,
    title: "Paid Acquisition Playbook — Indonesian",
    createdAt: isoInstant("2026-02-02T08:00:00.000Z"),
    committedAt: isoInstant("2026-04-01T12:00:00.000Z"),
  },
  {
    id: oid("opp_pm_fundamentals_tr_tr"),
    tenantId: TENANT_ID,
    courseId: asId<"Course">("crs_pm_fundamentals"),
    locale: "tr-TR",
    stage: "committed",
    assumptionSetId: ASSUMPTION_SET_IDS.base,
    title: "Project Management Fundamentals — Turkish",
    createdAt: isoInstant("2026-01-08T16:20:00.000Z"),
    committedAt: isoInstant("2026-02-23T14:00:00.000Z"),
  },
  {
    id: oid("opp_personal_finance_hi_in"),
    tenantId: TENANT_ID,
    courseId: asId<"Course">("crs_personal_finance_core"),
    locale: "hi-IN",
    stage: "committed",
    assumptionSetId: ASSUMPTION_SET_IDS.conservative,
    title: "Personal Finance Core — Hindi",
    createdAt: isoInstant("2026-03-11T07:30:00.000Z"),
    committedAt: isoInstant("2026-05-04T11:45:00.000Z"),
  },
  {
    id: oid("opp_ux_research_ja_jp"),
    tenantId: TENANT_ID,
    courseId: asId<"Course">("crs_ux_research"),
    locale: "ja-JP",
    stage: "committed",
    assumptionSetId: ASSUMPTION_SET_IDS.conservative,
    title: "UX Research Without a Research Team — Japanese",
    createdAt: isoInstant("2026-04-20T02:15:00.000Z"),
    committedAt: isoInstant("2026-06-15T03:00:00.000Z"),
  },
  {
    id: oid("opp_gridpilot_de_de"),
    tenantId: TENANT_ID,
    courseId: asId<"Course">("crs_gridpilot_2024"),
    locale: "de-DE",
    stage: "committed",
    assumptionSetId: ASSUMPTION_SET_IDS.optimistic,
    title: "Mastering GridPilot 2024 — German",
    createdAt: isoInstant("2026-02-14T09:00:00.000Z"),
    committedAt: isoInstant("2026-03-30T09:00:00.000Z"),
  },

  /* ------------------------------------------------------- prospects (9) */
  {
    id: oid("opp_react_patterns_fr_fr"),
    tenantId: TENANT_ID,
    courseId: asId<"Course">("crs_react_patterns"),
    locale: "fr-FR",
    stage: "prospect",
    assumptionSetId: ASSUMPTION_SET_IDS.base,
    title: "React Patterns — French",
    createdAt: isoInstant("2026-07-02T10:00:00.000Z"),
  },
  {
    id: oid("opp_portrait_lighting_ar_eg"),
    tenantId: TENANT_ID,
    courseId: asId<"Course">("crs_portrait_lighting"),
    locale: "ar-EG",
    stage: "prospect",
    assumptionSetId: ASSUMPTION_SET_IDS.conservative,
    title: "Portrait Lighting — Egyptian Arabic",
    createdAt: isoInstant("2026-07-09T08:40:00.000Z"),
  },
  {
    id: oid("opp_business_english_tr_tr"),
    tenantId: TENANT_ID,
    courseId: asId<"Course">("crs_business_english"),
    locale: "tr-TR",
    stage: "prospect",
    assumptionSetId: ASSUMPTION_SET_IDS.base,
    title: "Business English for Client Calls — Turkish",
    createdAt: isoInstant("2026-07-15T12:00:00.000Z"),
  },
  {
    id: oid("opp_excel_modelling_pt_br"),
    tenantId: TENANT_ID,
    courseId: asId<"Course">("crs_excel_financial_modelling"),
    locale: "pt-BR",
    stage: "prospect",
    assumptionSetId: ASSUMPTION_SET_IDS.base,
    title: "Financial Modelling in Spreadsheets — Brazilian Portuguese",
    createdAt: isoInstant("2026-07-21T09:15:00.000Z"),
  },
  {
    id: oid("opp_devops_pipelines_de_de"),
    tenantId: TENANT_ID,
    courseId: asId<"Course">("crs_devops_pipelines"),
    locale: "de-DE",
    stage: "prospect",
    assumptionSetId: ASSUMPTION_SET_IDS.conservative,
    title: "Delivery Pipelines — German",
    createdAt: isoInstant("2026-07-28T13:30:00.000Z"),
  },
  {
    id: oid("opp_design_systems_ja_jp"),
    tenantId: TENANT_ID,
    courseId: asId<"Course">("crs_design_systems"),
    locale: "ja-JP",
    stage: "prospect",
    assumptionSetId: ASSUMPTION_SET_IDS.conservative,
    title: "Design Systems for Small Product Teams — Japanese",
    createdAt: isoInstant("2026-08-03T01:20:00.000Z"),
  },
  {
    id: oid("opp_agile_delivery_es_mx"),
    tenantId: TENANT_ID,
    courseId: asId<"Course">("crs_agile_delivery"),
    locale: "es-MX",
    stage: "prospect",
    assumptionSetId: ASSUMPTION_SET_IDS.base,
    title: "Agile Delivery — Mexican Spanish",
    createdAt: isoInstant("2026-08-10T15:00:00.000Z"),
  },
  {
    id: oid("opp_python_dataviz_hi_in"),
    tenantId: TENANT_ID,
    courseId: asId<"Course">("crs_python_dataviz"),
    locale: "hi-IN",
    stage: "prospect",
    assumptionSetId: ASSUMPTION_SET_IDS.optimistic,
    title: "Python Data Visualisation — Hindi",
    createdAt: isoInstant("2026-08-17T06:45:00.000Z"),
  },
  {
    id: oid("opp_seo_foundations_id_id"),
    tenantId: TENANT_ID,
    courseId: asId<"Course">("crs_seo_foundations"),
    locale: "id-ID",
    stage: "prospect",
    assumptionSetId: ASSUMPTION_SET_IDS.base,
    title: "Search Visibility Foundations — Indonesian",
    createdAt: isoInstant("2026-08-24T04:10:00.000Z"),
  },

  /* -------------------------------------------------------- archived (1) */
  {
    id: oid("opp_k8s_ops_ja_jp"),
    tenantId: TENANT_ID,
    courseId: asId<"Course">("crs_k8s_ops"),
    locale: "ja-JP",
    stage: "archived",
    assumptionSetId: ASSUMPTION_SET_IDS.conservative,
    title: "Container Orchestration Operations — Japanese",
    createdAt: isoInstant("2026-05-06T02:00:00.000Z"),
    archivedReason:
      "Fast-decay source at rating 3.9, no partner in ja-JP, and the rights holder " +
      "declined synthetic voice. Killed at screening rather than carried as a prospect.",
  },
]);

export const OPPORTUNITY_BY_ID: ReadonlyMap<string, Opportunity> = new Map(
  OPPORTUNITIES.map((o) => [o.id, o]),
);

/* --------------------------------------------------------------- editions */

export const EDITIONS: readonly Edition[] = Object.freeze<Edition[]>([
  {
    id: CANONICAL_EDITION_ID,
    tenantId: TENANT_ID,
    opportunityId: CANONICAL_OPPORTUNITY_ID,
    tier: "ai_dub",
    channel: "hotmart_marketplace",
    sourceVersion: "2026.02",
    status: "launched",
    launchedOn: isoDate("2025-07-15"),
  },
  {
    id: eid("edn_b2b_sales_es_es_v1"),
    tenantId: TENANT_ID,
    opportunityId: oid("opp_b2b_sales_es_es"),
    tier: "ai_dub",
    channel: "hotmart_marketplace",
    sourceVersion: "2026.03",
    status: "launched",
    launchedOn: isoDate("2025-09-01"),
  },
  {
    id: eid("edn_sql_analytics_es_mx_v1"),
    tenantId: TENANT_ID,
    opportunityId: oid("opp_sql_analytics_es_mx"),
    tier: "ai_dub",
    channel: "hotmart_marketplace",
    sourceVersion: "2026.04",
    status: "in_production",
  },
  {
    id: eid("edn_paid_ads_id_id_v1"),
    tenantId: TENANT_ID,
    opportunityId: oid("opp_paid_ads_id_id"),
    tier: "localized_assets",
    channel: "hotmart_marketplace",
    sourceVersion: "2026.05",
    status: "in_production",
  },
  {
    id: eid("edn_pm_fundamentals_tr_tr_v1"),
    tenantId: TENANT_ID,
    opportunityId: oid("opp_pm_fundamentals_tr_tr"),
    /** ai_dub into the Subscriptions Program: the coupled tier/channel decision, wrong. */
    tier: "ai_dub",
    channel: "udemy_subscriptions",
    sourceVersion: "2026.01",
    status: "in_review",
  },
  {
    id: eid("edn_personal_finance_hi_in_v1"),
    tenantId: TENANT_ID,
    opportunityId: oid("opp_personal_finance_hi_in"),
    tier: "ai_dub",
    channel: "hotmart_marketplace",
    sourceVersion: "2026.03",
    status: "in_production",
  },
  {
    id: eid("edn_ux_research_ja_jp_v1"),
    tenantId: TENANT_ID,
    opportunityId: oid("opp_ux_research_ja_jp"),
    tier: "subtitles",
    /**
     * hotmart_marketplace, not udemy_marketplace, ON PURPOSE. This edition must
     * block on the PARTNER gate and nothing else, and `udemy_marketplace` has no
     * eligibility rule on file, so the channel gate fails closed with
     * CHANNEL_NO_RULE as well — two blocks, and the partner gate can no longer be
     * tested without the channel gate masking it.
     */
    channel: "hotmart_marketplace",
    sourceVersion: "2026.02",
    status: "planned",
  },
  {
    id: eid("edn_gridpilot_de_de_v1"),
    tenantId: TENANT_ID,
    opportunityId: oid("opp_gridpilot_de_de"),
    tier: "subtitles",
    channel: "hotmart_marketplace",
    /** Source drifted to 2024.07 while the edition was cut from 2024.03: re-sync. */
    sourceVersion: "2024.03",
    status: "paused",
  },
  /* Two planned editions sitting on PROSPECTS — tier/channel exploration only.
     Rights are not secured for these, so gates are not evaluated on them. */
  {
    id: eid("edn_react_patterns_fr_fr_v1"),
    tenantId: TENANT_ID,
    opportunityId: oid("opp_react_patterns_fr_fr"),
    tier: "subtitles",
    channel: "direct",
    sourceVersion: "2026.03",
    status: "planned",
  },
  {
    id: eid("edn_portrait_lighting_ar_eg_v1"),
    tenantId: TENANT_ID,
    opportunityId: oid("opp_portrait_lighting_ar_eg"),
    tier: "ai_dub",
    channel: "hotmart_marketplace",
    sourceVersion: "2025.06",
    status: "planned",
  },
]);

export const EDITION_BY_ID: ReadonlyMap<string, Edition> = new Map(EDITIONS.map((e) => [e.id, e]));

/** Editions with sales history. Only a launched edition can have transactions. */
export const LAUNCHED_EDITION_IDS: readonly EditionId[] = Object.freeze(
  EDITIONS.filter((e) => e.status === "launched").map((e) => e.id),
);

/* ------------------------------------------------------- pipeline stages */

/**
 * Per-edition progress through the thirteen production stages.
 *
 * `done` is how many stages are complete; `blockedAt` names the stage that is
 * stuck (which is where the corresponding gate bites). Stage rows are derived
 * so the thirteen-stage sequence can never drift from `PIPELINE_STAGES`.
 */
interface Progress {
  readonly editionId: string;
  readonly done: number;
  readonly blockedAt?: StageKind;
  readonly owner: string;
  readonly note?: string;
}

const PROGRESS: readonly Progress[] = [
  { editionId: "edn_negotiation_pt_br_v1", done: 13, owner: "Bandeirante Cursos" },
  { editionId: "edn_b2b_sales_es_es_v1", done: 13, owner: "Meseta Formacion" },
  {
    editionId: "edn_sql_analytics_es_mx_v1",
    done: 6,
    blockedAt: "voice",
    owner: "Altiplano Aprende",
    note: "Voice stage cannot start: synthetic-voice consent is requested, not granted.",
  },
  {
    editionId: "edn_paid_ads_id_id_v1",
    done: 8,
    blockedAt: "asset_replacement",
    owner: "Nusantara Kelas",
    note: "Swipe-file creative is not sublicensable and the spend export is unresolved.",
  },
  {
    editionId: "edn_pm_fundamentals_tr_tr_v1",
    done: 11,
    blockedAt: "store_copy",
    owner: "Bogazici Egitim Atolyesi",
    note: "Store copy is on hold pending a channel decision; the tier is ineligible here.",
  },
  {
    editionId: "edn_personal_finance_hi_in_v1",
    done: 7,
    blockedAt: "native_review",
    owner: "Chaupal Learning Network",
    note: "No reviewer credentialed for regulated financial claims is available in hi-IN.",
  },
  {
    editionId: "edn_ux_research_ja_jp_v1",
    done: 2,
    blockedAt: "glossary",
    owner: "unassigned",
    note: "No local partner in ja-JP to own glossary or launch.",
  },
  {
    editionId: "edn_gridpilot_de_de_v1",
    done: 4,
    blockedAt: "translation",
    owner: "Lernwerk Kollektiv",
    note: "Paused: source drifted from 2024.03 to 2024.07 mid-production.",
  },
  { editionId: "edn_react_patterns_fr_fr_v1", done: 1, owner: "unassigned" },
  { editionId: "edn_portrait_lighting_ar_eg_v1", done: 0, owner: "unassigned" },
];

/** Deterministic per-stage effort and cost. No randomness anywhere in the corpus. */
const STAGE_HOURS: Readonly<Record<StageKind, number>> = {
  source_ingest: 2,
  transcript: 6,
  glossary: 4,
  translation: 18,
  cultural_adaptation: 10,
  timing_fit: 8,
  voice: 12,
  native_review: 14,
  asset_replacement: 9,
  qa_signoff: 5,
  store_copy: 3,
  pricing: 2,
  launch: 3,
};
const STAGE_HOURLY_MINOR = 5500n;
const STAGE_SLA: Readonly<Record<StageKind, number>> = {
  source_ingest: 1,
  transcript: 2,
  glossary: 2,
  translation: 7,
  cultural_adaptation: 5,
  timing_fit: 4,
  voice: 5,
  native_review: 7,
  asset_replacement: 6,
  qa_signoff: 3,
  store_copy: 2,
  pricing: 1,
  launch: 1,
};

function buildStages(): readonly PipelineStage[] {
  const out: PipelineStage[] = [];
  for (const p of PROGRESS) {
    PIPELINE_STAGES.forEach((kind, i) => {
      const isBlocked = p.blockedAt === kind;
      const status: PipelineStage["status"] = isBlocked
        ? "blocked"
        : i < p.done
          ? "done"
          : i === p.done
            ? "in_progress"
            : "not_started";
      const hours = STAGE_HOURS[kind];
      out.push(
        Object.freeze({
          id: `stg_${p.editionId}_${kind}`,
          tenantId: TENANT_ID,
          editionId: p.editionId,
          kind,
          status,
          ownerName: p.owner,
          studioHours: status === "not_started" ? 0 : hours,
          cost: money(status === "not_started" ? 0n : BigInt(hours) * STAGE_HOURLY_MINOR),
          slaDays: STAGE_SLA[kind],
          ...(status === "not_started" ? {} : { startedAt: isoInstant("2026-06-01T09:00:00.000Z") }),
          ...(status === "done" ? { completedAt: isoInstant("2026-06-20T17:00:00.000Z") } : {}),
          ...(isBlocked && p.note ? { note: p.note } : {}),
        }),
      );
    });
  }
  return Object.freeze(out);
}

export const PIPELINE_STAGE_ROWS: readonly PipelineStage[] = buildStages();

export const stagesForEdition = (editionId: string): readonly PipelineStage[] =>
  PIPELINE_STAGE_ROWS.filter((s) => s.editionId === editionId);

/**
 * PROGRESS, NOT SIGN-OFF. A `native_review` stage marked `done` says the review
 * work reached that column on the board. It is NOT the record of a named
 * reviewer's sign-off — that is `ComplianceSignoff`, and the corpus rows live in
 * `./compliance.ts`. This helper used to be spelled `hasNativeReviewerSignoff()`
 * and was the second, invisible representation of a fact the compliance gate
 * reads: the gate could not see it, so every regulated edition would have
 * blocked. Use `hasComplianceSignoff()` for the sign-off question.
 */
export const nativeReviewCompleted = (editionId: string): boolean =>
  PIPELINE_STAGE_ROWS.some(
    (s) =>
      s.editionId === editionId &&
      s.kind === "native_review" &&
      s.status === "done" &&
      s.ownerName !== undefined &&
      s.ownerName !== "unassigned",
  );

/* -------------------------------------------------------- offer ownership */

const own = (
  editionId: string,
  local: string,
  refundHandler: string,
): OfferOwnership =>
  Object.freeze({
    editionId: eid(editionId),
    producerOfRecord: "Crosscourse Operations (operator)",
    checkoutOwner: local,
    attributionOwner: local,
    couponOwner: "Crosscourse Operations (operator)",
    pixelOwner: local,
    learnerSupportOwner: local,
    instructorQaOwner: "Crosscourse Operations (operator)",
    refundHandler,
  });

export const OFFER_OWNERSHIP: readonly OfferOwnership[] = Object.freeze<OfferOwnership[]>([
  own("edn_negotiation_pt_br_v1", "Bandeirante Cursos", "Hotmart (platform policy)"),
  own("edn_b2b_sales_es_es_v1", "Meseta Formacion", "Hotmart (platform policy)"),
  own("edn_sql_analytics_es_mx_v1", "Altiplano Aprende", "Hotmart (platform policy)"),
  own("edn_paid_ads_id_id_v1", "Nusantara Kelas", "Hotmart (platform policy)"),
  own("edn_pm_fundamentals_tr_tr_v1", "Bogazici Egitim Atolyesi", "Udemy (platform policy)"),
  own("edn_personal_finance_hi_in_v1", "Chaupal Learning Network", "Hotmart (platform policy)"),
  own("edn_ux_research_ja_jp_v1", "unassigned", "Udemy (platform policy)"),
  own("edn_gridpilot_de_de_v1", "Lernwerk Kollektiv", "Hotmart (platform policy)"),
  own("edn_react_patterns_fr_fr_v1", "Crosscourse Operations (operator)", "Crosscourse Operations (operator)"),
  own("edn_portrait_lighting_ar_eg_v1", "unassigned", "Hotmart (platform policy)"),
]);

export const OWNERSHIP_BY_EDITION: ReadonlyMap<string, OfferOwnership> = new Map(
  OFFER_OWNERSHIP.map((o) => [o.editionId, o]),
);
