/**
 * Crosscourse corpus — regulated-claims sign-offs.
 *
 * THE ONE SOURCE OF TRUTH FOR "A NAMED REVIEWER SIGNED OFF".
 *
 * This file exists because the same fact was previously recorded twice: the
 * gates engine declared its own `RegulatedClaimsSignoff` input type, while this
 * corpus recorded a sign-off as a `native_review` pipeline stage marked `done`
 * with a named owner. Both compiled, both passed their own tests, and wired
 * together the compliance gate saw ZERO sign-offs and blocked every
 * regulated-claims edition. The vocabulary now lives in `@/contracts` as
 * `ComplianceSignoff`, and the rows live here.
 *
 * A `native_review` pipeline stage is PROGRESS, not a record of sign-off: it
 * says the review work reached the board's native-review column. The sign-off
 * itself — who signed, for which territory, when — is a row below.
 * `corpus.test.ts` asserts the two can never disagree: an edition has a
 * sign-off row if and only if its `native_review` stage is `done` with a named
 * owner.
 *
 * Every row is SIMULATED, like the rest of the corpus. It records a
 * declaration; it is not a legal or regulatory determination.
 */
import type { ComplianceSignoff, EditionId, Id, ReviewerId } from "@/contracts";
import { asId, isoInstant } from "@/contracts";
import { TENANT_ID } from "./partners";
import { TERRITORY_BY_EDITION } from "./rights";

const sgn = (v: string): Id<"ComplianceSignoff"> => asId<"ComplianceSignoff">(v);
const eid = (v: string): EditionId => asId<"Edition">(v);
const rid = (v: string): ReviewerId => asId<"Reviewer">(v);

interface SignoffPlan {
  readonly editionId: string;
  readonly reviewerName: string;
  /** Present when the reviewer has a row in `REVIEWERS`. Optional by contract. */
  readonly reviewerId?: string;
  readonly note: string;
}

/**
 * The four editions whose native review actually completed under a named
 * reviewer. Everything else has no sign-off, which is the honest answer:
 *
 *   edn_negotiation_pt_br_v1       signed (canonical edition)
 *   edn_b2b_sales_es_es_v1         signed
 *   edn_paid_ads_id_id_v1          signed
 *   edn_pm_fundamentals_tr_tr_v1   signed
 *   edn_personal_finance_hi_in_v1  NOT SIGNED — regulated claims, hi-IN review
 *                                  is stuck: this is what the compliance gate
 *                                  is here to catch.
 *
 * `signedAt` is the instant the edition's `native_review` stage completed.
 */
const PLANS: readonly SignoffPlan[] = [
  {
    editionId: "edn_negotiation_pt_br_v1",
    reviewerName: "Beatriz Almeida",
    reviewerId: "rev_pt_br_almeida",
    note: "Negotiation register and Brazilian business vocabulary reviewed in full.",
  },
  {
    editionId: "edn_b2b_sales_es_es_v1",
    reviewerName: "Nuria Ferrer",
    reviewerId: "rev_es_es_ferrer",
    note: "Peninsular Spanish sales register reviewed; no regulated claims in scope.",
  },
  {
    editionId: "edn_paid_ads_id_id_v1",
    reviewerName: "Rangga Wijaya",
    reviewerId: "rev_id_id_wijaya",
    note: "Advertising-platform terminology reviewed against local ad-platform wording.",
  },
  {
    editionId: "edn_pm_fundamentals_tr_tr_v1",
    reviewerName: "Elif Demirtas",
    /* No `REVIEWERS` row: the review was done by the local partner's named
       lead, engaged for this edition only. The contract makes `reviewerId`
       optional precisely so a named human without a reviewer record still
       counts — an anonymous sign-off would not. */
    note: "Reviewed by the local partner's named localization lead (no reviewer record on file).",
  },
];

/** The instant each signed edition's `native_review` stage completed. */
const SIGNED_AT = "2026-06-20T17:00:00.000Z";

function buildSignoffs(): readonly ComplianceSignoff[] {
  return Object.freeze(
    PLANS.map((p) => {
      const territory = TERRITORY_BY_EDITION[p.editionId];
      if (territory === undefined) {
        throw new Error(`no territory mapped for edition ${p.editionId}`);
      }
      if (p.reviewerName.trim() === "") {
        throw new Error(`sign-off for ${p.editionId} has no named reviewer`);
      }
      return Object.freeze({
        id: sgn(`sgn_${p.editionId}`),
        tenantId: TENANT_ID,
        editionId: eid(p.editionId),
        reviewerName: p.reviewerName,
        ...(p.reviewerId === undefined ? {} : { reviewerId: rid(p.reviewerId) }),
        territory,
        signedAt: isoInstant(SIGNED_AT),
        note: p.note,
      });
    }),
  );
}

export const COMPLIANCE_SIGNOFFS: readonly ComplianceSignoff[] = buildSignoffs();

export const signoffsForEdition = (editionId: string): readonly ComplianceSignoff[] =>
  COMPLIANCE_SIGNOFFS.filter((s) => s.editionId === editionId);

/**
 * Whether a named reviewer signed this edition off. Replaces the old
 * `hasNativeReviewerSignoff()`, which read the pipeline board — the second
 * representation of this fact that the compliance gate could not see.
 */
export const hasComplianceSignoff = (editionId: string): boolean =>
  signoffsForEdition(editionId).length > 0;
