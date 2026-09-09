/**
 * Crosscourse corpus — rights declarations, asset clearances, voice consent.
 *
 * RIGHTS ARE DECLARATIONS, NOT CONCLUSIONS. Nothing here adjudicates chain of
 * title. Each row records what the operator says is on file, with provenance,
 * plus a metadata-only attachment reference. Crosscourse ingests no binaries.
 *
 * The rows are shaped so the six gates produce a MIX of outcomes:
 *
 *   edn_negotiation_pt_br_v1       every gate passes  (canonical)
 *   edn_b2b_sales_es_es_v1         every gate passes
 *   edn_sql_analytics_es_mx_v1     RIGHTS blocked     synthetic_voice requested, not granted
 *   edn_paid_ads_id_id_v1          CLEARANCE blocked  ast_ads_02 has no decision at all
 *   edn_pm_fundamentals_tr_tr_v1   CHANNEL blocked    ai_dub into udemy_subscriptions
 *   edn_personal_finance_hi_in_v1  COMPLIANCE blocked regulated claims, no signed reviewer
 *   edn_ux_research_ja_jp_v1       PARTNER blocked    ja-JP has no partner row
 *   edn_gridpilot_de_de_v1         SHELF LIFE blocked fast decay, 2024-pinned source
 *
 * Each blocked edition is blocked on exactly ONE gate, so a gate can be tested
 * without another gate masking it.
 */
import type {
  AssetClearance,
  AttachmentRef,
  EditionId,
  Id,
  Provenance,
  RightKind,
  RightsDeclaration,
  RightsState,
  VoiceConsent,
} from "@/contracts";
import { TIER_REQUIRED_RIGHTS, asId, isoDate, isoInstant } from "@/contracts";
import { declared, defaulted } from "./provenance";
import { assetsForCourse } from "./source-assets";
import { EDITIONS, OPPORTUNITY_BY_ID } from "./opportunities";
import { TENANT_ID } from "./partners";
import { COURSE_BY_ID } from "./courses";

const eid = (v: string): EditionId => asId<"Edition">(v);

/** Metadata + external reference + digest. Never a file. */
const attachment = (label: string, slug: string): AttachmentRef =>
  Object.freeze({
    label,
    externalUrl: `https://example.invalid/crosscourse-demo/${slug}`,
    recordedAt: isoInstant("2026-06-01T10:00:00.000Z"),
  });

/**
 * Territory the edition is licensed for, derived from the opportunity locale.
 * Exported because a rights grant, a compliance sign-off and a gate evaluation
 * must all mean the same territory for the same edition.
 */
export const TERRITORY_BY_EDITION: Readonly<Record<string, string>> = {
  edn_negotiation_pt_br_v1: "BR",
  edn_b2b_sales_es_es_v1: "ES",
  edn_sql_analytics_es_mx_v1: "MX",
  edn_paid_ads_id_id_v1: "ID",
  edn_pm_fundamentals_tr_tr_v1: "TR",
  edn_personal_finance_hi_in_v1: "IN",
  edn_ux_research_ja_jp_v1: "JP",
  edn_gridpilot_de_de_v1: "DE",
  edn_react_patterns_fr_fr_v1: "FR",
  edn_portrait_lighting_ar_eg_v1: "EG",
};

interface RightsPlan {
  readonly editionId: string;
  readonly termFrom: string;
  readonly termTo: string;
  readonly exclusive: boolean;
  /** Every right this edition's tier requires, plus the extras listed. */
  readonly extras: readonly RightKind[];
  /** Overrides for rights that are NOT granted. Everything else is granted. */
  readonly states?: Readonly<Partial<Record<RightKind, RightsState>>>;
  readonly note: string;
}

const PLANS: readonly RightsPlan[] = [
  {
    editionId: "edn_negotiation_pt_br_v1",
    termFrom: "2025-06-01",
    termTo: "2028-05-31",
    exclusive: true,
    extras: ["marketing_excerpts", "sublicense_coproducer"],
    note: "Canonical edition. Exclusive Brazilian grant, three-year term, all rights granted.",
  },
  {
    editionId: "edn_b2b_sales_es_es_v1",
    termFrom: "2025-08-01",
    termTo: "2028-07-31",
    exclusive: false,
    extras: ["marketing_excerpts", "sublicense_coproducer"],
    note: "Non-exclusive Spanish grant with an explicit co-producer sublicence clause.",
  },
  {
    editionId: "edn_sql_analytics_es_mx_v1",
    termFrom: "2026-03-01",
    termTo: "2029-02-28",
    exclusive: false,
    extras: ["sublicense_coproducer"],
    states: { synthetic_voice: "requested" },
    note:
      "Translate, adapt and dub are granted. SYNTHETIC VOICE IS ONLY REQUESTED, " +
      "and an ai_dub tier requires it: the rights gate blocks here.",
  },
  {
    editionId: "edn_paid_ads_id_id_v1",
    termFrom: "2026-04-01",
    termTo: "2028-03-31",
    exclusive: false,
    extras: ["sublicense_coproducer"],
    note: "Rights are complete. The block on this edition is asset clearance, not rights.",
  },
  {
    editionId: "edn_pm_fundamentals_tr_tr_v1",
    termFrom: "2026-02-01",
    termTo: "2029-01-31",
    exclusive: false,
    extras: ["marketing_excerpts", "sublicense_coproducer"],
    note: "Rights are complete. The block is the channel refusing this production tier.",
  },
  {
    editionId: "edn_personal_finance_hi_in_v1",
    termFrom: "2026-05-01",
    termTo: "2029-04-30",
    exclusive: false,
    extras: ["sublicense_coproducer"],
    note: "Rights are complete. The block is an unsigned regulated-claims review.",
  },
  {
    editionId: "edn_ux_research_ja_jp_v1",
    termFrom: "2026-06-01",
    termTo: "2029-05-31",
    exclusive: false,
    extras: ["marketing_excerpts"],
    note: "Subtitle-tier grant is complete. The block is the absence of any ja-JP partner.",
  },
  {
    editionId: "edn_gridpilot_de_de_v1",
    termFrom: "2026-03-15",
    termTo: "2028-03-14",
    exclusive: false,
    extras: ["marketing_excerpts"],
    note: "Subtitle-tier grant is complete. The block is shelf life on a 2024-pinned source.",
  },
  {
    editionId: "edn_react_patterns_fr_fr_v1",
    termFrom: "2026-09-01",
    termTo: "2029-08-31",
    exclusive: false,
    extras: [],
    states: { translate: "requested" },
    note: "PROSPECT. Rights are not secured; gates are not evaluated at this stage.",
  },
  {
    editionId: "edn_portrait_lighting_ar_eg_v1",
    termFrom: "2026-09-01",
    termTo: "2029-08-31",
    exclusive: false,
    extras: ["marketing_excerpts"],
    states: {
      translate: "requested",
      adapt: "requested",
      dub: "not_requested",
      synthetic_voice: "not_requested",
      marketing_excerpts: "expired",
    },
    note:
      "PROSPECT. Rights are mid-negotiation and the marketing-excerpt grant from a " +
      "previous approach has already expired.",
  },
];

function buildDeclarations(): readonly RightsDeclaration[] {
  const out: RightsDeclaration[] = [];
  for (const plan of PLANS) {
    const edition = EDITIONS.find((e) => e.id === plan.editionId);
    if (!edition) throw new Error(`rights plan references unknown edition ${plan.editionId}`);
    const territory = TERRITORY_BY_EDITION[plan.editionId];
    if (!territory) throw new Error(`no territory mapped for edition ${plan.editionId}`);
    const rights: readonly RightKind[] = [
      ...TIER_REQUIRED_RIGHTS[edition.tier],
      ...plan.extras,
    ];
    for (const right of rights) {
      const state: RightsState = plan.states?.[right] ?? "granted";
      const prov: Provenance =
        state === "granted"
          ? declared(plan.note)
          : defaulted(`${plan.note} Current state for ${right}: ${state}.`);
      out.push(
        Object.freeze({
          id: asId<"RightsDeclaration">(`rgt_${plan.editionId}_${right}`),
          tenantId: TENANT_ID,
          editionId: eid(plan.editionId),
          right,
          territory,
          termFrom: isoDate(plan.termFrom),
          termTo: isoDate(plan.termTo),
          exclusive: plan.exclusive,
          state,
          provenance: prov,
          ...(state === "granted"
            ? { attachment: attachment(`Grant letter — ${right}`, `${plan.editionId}-${right}`) }
            : {}),
        }),
      );
    }
  }
  return Object.freeze(out);
}

export const RIGHTS_DECLARATIONS: readonly RightsDeclaration[] = buildDeclarations();

export const declarationsForEdition = (editionId: string): readonly RightsDeclaration[] =>
  RIGHTS_DECLARATIONS.filter((d) => d.editionId === editionId);

/* ------------------------------------------------------- asset clearance */

/**
 * Editions whose clearance is deliberately incomplete. `missing` means NO
 * DECISION HAS BEEN TAKEN, which is not the same as "cleared because nobody
 * complained" — that conflation is the failure this table exists to prevent.
 */
const CLEARANCE_OVERRIDES: Readonly<Record<string, AssetClearance["status"]>> = {
  "edn_paid_ads_id_id_v1|ast_ads_02": "missing",
};

/** Editions that get clearance rows at all: committed ones. */
const CLEARED_EDITION_IDS: readonly string[] = [
  "edn_negotiation_pt_br_v1",
  "edn_b2b_sales_es_es_v1",
  "edn_sql_analytics_es_mx_v1",
  "edn_paid_ads_id_id_v1",
  "edn_pm_fundamentals_tr_tr_v1",
  "edn_personal_finance_hi_in_v1",
  "edn_ux_research_ja_jp_v1",
  "edn_gridpilot_de_de_v1",
];

function buildClearances(): readonly AssetClearance[] {
  const out: AssetClearance[] = [];
  for (const editionId of CLEARED_EDITION_IDS) {
    const edition = EDITIONS.find((e) => e.id === editionId);
    if (!edition) throw new Error(`clearance references unknown edition ${editionId}`);
    const opp = OPPORTUNITY_BY_ID.get(edition.opportunityId);
    if (!opp) throw new Error(`edition ${editionId} references unknown opportunity`);
    for (const asset of assetsForCourse(opp.courseId)) {
      const override = CLEARANCE_OVERRIDES[`${editionId}|${asset.id}`];
      const status: AssetClearance["status"] =
        override ?? (asset.sublicensable === "no" ? "replace" : "cleared");
      const id: Id<"AssetClearance"> = asId<"AssetClearance">(`clr_${editionId}_${asset.id}`);
      out.push(
        Object.freeze({
          id,
          tenantId: TENANT_ID,
          editionId: eid(editionId),
          sourceAssetId: asset.id,
          status,
          ...(status === "replace"
            ? {
                replacementPlan:
                  `Replace with an in-house equivalent during asset_replacement. ` +
                  `Original is not sublicensable: ${asset.description}.`,
              }
            : {}),
          provenance:
            status === "missing"
              ? defaulted(
                  "No clearance decision has been taken on this asset. Absence of a " +
                    "decision is not a clearance.",
                )
              : status === "replace"
                ? declared("Operator recorded a replacement plan rather than a clearance.")
                : asset.sublicensable === "unknown"
                  ? declared(
                      "Sublicensability was unknown; the operator recorded a written " +
                        "confirmation from the licensor before clearing it.",
                    )
                  : declared("Licence on file permits sublicensing to a local co-producer."),
        }),
      );
    }
  }
  return Object.freeze(out);
}

export const ASSET_CLEARANCES: readonly AssetClearance[] = buildClearances();

export const clearancesForEdition = (editionId: string): readonly AssetClearance[] =>
  ASSET_CLEARANCES.filter((c) => c.editionId === editionId);

/* ----------------------------------------------------------- voice consent */

/** Tiers that actually synthesise a voice. Subtitle editions need no consent. */
const VOICE_TIERS = new Set(["ai_dub", "localized_assets"]);

const VOICE_STATE_OVERRIDES: Readonly<Record<string, VoiceConsent["state"]>> = {
  edn_sql_analytics_es_mx_v1: "requested",
  edn_portrait_lighting_ar_eg_v1: "not_requested",
};

function buildVoiceConsents(): readonly VoiceConsent[] {
  const out: VoiceConsent[] = [];
  for (const edition of EDITIONS) {
    if (!VOICE_TIERS.has(edition.tier)) continue;
    const opp = OPPORTUNITY_BY_ID.get(edition.opportunityId);
    if (!opp) throw new Error(`edition ${edition.id} references unknown opportunity`);
    const course = COURSE_BY_ID.get(opp.courseId);
    if (!course) throw new Error(`opportunity ${opp.id} references unknown course`);
    const territory = TERRITORY_BY_EDITION[edition.id] ?? "??";
    const state = VOICE_STATE_OVERRIDES[edition.id] ?? "granted";
    out.push(
      Object.freeze({
        id: asId<"VoiceConsent">(`vcs_${edition.id}`),
        tenantId: TENANT_ID,
        editionId: edition.id,
        subjectName: course.instructor,
        state,
        scopeNote:
          `Synthetic voice in ${opp.locale} for territory ${territory}, limited to this ` +
          `edition and its marketing excerpts. No voice model retention beyond the term.`,
        provenance:
          state === "granted"
            ? declared("Consent recorded in the signed grant letter.")
            : defaulted(`Consent is ${state}. A synthetic voice may not be produced.`),
        ...(state === "granted"
          ? { attachment: attachment("Voice consent rider", `${edition.id}-voice`) }
          : {}),
      }),
    );
  }
  return Object.freeze(out);
}

export const VOICE_CONSENTS: readonly VoiceConsent[] = buildVoiceConsents();

export const voiceConsentForEdition = (editionId: string): VoiceConsent | undefined =>
  VOICE_CONSENTS.find((v) => v.editionId === editionId);
