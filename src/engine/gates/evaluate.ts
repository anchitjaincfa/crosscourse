/**
 * Crosscourse — the six feasibility gates.
 *
 * Gates are BOOLEAN, BLOCKING and evaluated AT COMMIT ONLY.
 *
 * NO GATE CONTRIBUTES TO ANY SCORE. A `GateResult` deliberately carries no
 * numeric field of any kind: no weight, no severity number, no partial credit.
 * Mixing a blocker into a ranking number double-counts it — the blocker already
 * decides feasibility, so adding it to a score lets a "high score" paper over an
 * impossibility. That is the specific error this design corrects, and the type
 * surface is the enforcement.
 *
 * PROSPECTS ARE NEVER BLOCKED. Blocking the top of the funnel would destroy the
 * screening tool: a prospect is precisely an opportunity whose rights are not yet
 * secured, so every rights gate would fail by construction. For a prospect,
 * `evaluateGates` returns an EMPTY, clearly-marked report — `evaluated: false`,
 * which is neither a pass nor a block. Callers must branch on `evaluated`, never
 * read `allPass` alone.
 *
 * Every reason code is taken from `GATE_REASONS` in `@/contracts`. No gate here
 * invents a reason string.
 */
import {
  DECAY_HALF_LIFE_MONTHS,
  GATE_REASONS,
  TIER_REQUIRED_RIGHTS,
  type AssetClearance,
  type Channel,
  type ChannelEligibilityRule,
  type Course,
  type Edition,
  type EditionId,
  type GateKind,
  type GateReasonCode,
  type GateReport,
  type GateResult,
  type ISODate,
  type ISOInstant,
  type OpportunityStage,
  type Partner,
  type ProductionTier,
  type RightKind,
  type RightsDeclaration,
  type SourceAsset,
  type VoiceConsent,
} from "@/contracts";

/* -------------------------------------------------------------------- ports */

/**
 * CHANNEL-ELIGIBILITY PORT.
 *
 * The channel gate does not own channel policy — `src/engine/rules/**` does, and
 * that module is written by a different agent. The gate therefore resolves
 * eligibility through this injected function, typed entirely against
 * `src/contracts/rules.ts`. Neither module has to edit the other to compose.
 *
 * Contract:
 *  - Return the ChannelEligibilityRule effective for `channel` on `on`
 *    (`effectiveFrom <= on` and, when present, `on <= effectiveTo`).
 *  - Return `undefined` when NO rule is on file. The gate then blocks with
 *    CHANNEL_NO_RULE: this is a commit decision, so it fails CLOSED. (Note the
 *    deliberate asymmetry with transaction import, where a missing rule yields
 *    an `unvalidated` result and must never block.)
 *  - The port must be pure and must not throw for an unknown channel.
 *
 * Tier acceptance is decided HERE, from `rule.acceptedTiers`, so that a port
 * implementation cannot smuggle in a different notion of "eligible".
 */
export type ChannelEligibilityPort = (query: {
  readonly channel: Channel;
  readonly on: ISODate;
}) => ChannelEligibilityRule | undefined;

/* ------------------------------------------------------------------- inputs */

/**
 * A named reviewer's sign-off on regulated claims for one territory.
 *
 * `src/contracts` has no entity for this (it has `Reviewer`, which is a person,
 * not an act of sign-off), so the gate declares the minimum shape it needs as an
 * input. It is an input record, not new domain vocabulary: it introduces no
 * enum, no reason code and no status of its own.
 */
export interface RegulatedClaimsSignoff {
  readonly id: string;
  readonly editionId: EditionId;
  /** Must be non-empty: an anonymous sign-off is not a sign-off. */
  readonly reviewerName: string;
  readonly territory: string;
  readonly signedAt: ISOInstant;
}

/** Only the course facts the gates actually read. */
export type GateCourse = Pick<Course, "id" | "decayClass" | "regulatedClaims">;
/** Only the edition facts the gates actually read. */
export type GateEdition = Pick<Edition, "id" | "tier" | "channel">;

export interface GateInput {
  /** Gates run at commit only. Anything other than "committed" is not assessed. */
  readonly stage: OpportunityStage;
  readonly edition: GateEdition;
  readonly course: GateCourse;
  /** Territory the rights must cover and the claims must be signed off for. */
  readonly territory: string;
  /** Locale the partner must cover. */
  readonly locale: string;
  readonly evaluatedAt: ISOInstant;
  readonly rights: readonly RightsDeclaration[];
  readonly voiceConsents: readonly VoiceConsent[];
  readonly sourceAssets: readonly SourceAsset[];
  readonly clearances: readonly AssetClearance[];
  readonly partners: readonly Partner[];
  readonly signoffs: readonly RegulatedClaimsSignoff[];
  /**
   * Months of trading the plan needs before it recovers its production outlay.
   * Supplied by the caller from the forecast; the gate never computes it.
   */
  readonly requiredPaybackMonths: number;
  readonly channelPort: ChannelEligibilityPort;
}

/** A gate report that also says whether the gates were assessed at all. */
export interface GateEvaluation extends GateReport {
  readonly stage: OpportunityStage;
  /**
   * `false` for a prospect: the report is EMPTY, not a pass and not a block.
   * `allPass` is `false` in that case only because the type demands a boolean;
   * it must never be read as "blocked".
   */
  readonly evaluated: boolean;
  readonly note?: string;
}

export const PROSPECT_NOT_ASSESSED_NOTE =
  "Gates are evaluated at commit only. This opportunity is not committed, so no " +
  "gate was assessed: this report is empty, which is neither a pass nor a block.";

/* ------------------------------------------------------------------ helpers */

const asDate = (t: ISOInstant): string => t.slice(0, 10);

/** A declaration covers a territory when it names it, or is worldwide. */
function territoryMatches(declared: string, wanted: string): boolean {
  const d = declared.trim().toUpperCase();
  return d === wanted.trim().toUpperCase() || d === "*" || d === "WW" || d === "WORLDWIDE";
}

/** ISO dates compare correctly as strings; the term is inclusive at both ends. */
const termContains = (d: RightsDeclaration, on: string): boolean =>
  d.termFrom <= on && on <= d.termTo;

function result(
  gate: GateKind,
  status: "pass" | "blocked",
  reasonCode: GateReasonCode,
  evidenceIds: readonly string[],
  evaluatedAt: ISOInstant,
  extra: { readonly unblockingAction?: string; readonly ruleSnapshotId?: string } = {},
): GateResult {
  return {
    gate,
    status,
    reasonCode,
    reason: GATE_REASONS[reasonCode],
    ...(extra.unblockingAction === undefined ? {} : { unblockingAction: extra.unblockingAction }),
    evidenceIds,
    evaluatedAt,
    ...(extra.ruleSnapshotId === undefined ? {} : { ruleSnapshotId: extra.ruleSnapshotId }),
  };
}

/* ------------------------------------------------------------ rights gate */

type RightVerdict =
  | { readonly ok: true; readonly evidenceIds: readonly string[] }
  | { readonly ok: false; readonly code: GateReasonCode; readonly evidenceIds: readonly string[] };

/**
 * One required right. Precedence when several declarations exist for it:
 * a granted, in-term, in-territory declaration wins outright; otherwise an
 * explicit refusal is reported ahead of an expiry, and an expiry ahead of
 * silence, because each is a strictly more informative failure than the next.
 */
function evaluateRight(
  right: RightKind,
  territory: string,
  on: string,
  declarations: readonly RightsDeclaration[],
): RightVerdict {
  const relevant = declarations.filter(
    (d) => d.right === right && territoryMatches(d.territory, territory),
  );
  const granted = relevant.filter((d) => d.state === "granted" && termContains(d, on));
  if (granted.length > 0) return { ok: true, evidenceIds: granted.map((d) => d.id) };

  const refused = relevant.filter((d) => d.state === "refused");
  if (refused.length > 0) {
    return { ok: false, code: "RIGHTS_REFUSED", evidenceIds: refused.map((d) => d.id) };
  }
  // Declared expired, or granted for a term that does not contain the date.
  const expired = relevant.filter(
    (d) => d.state === "expired" || (d.state === "granted" && !termContains(d, on)),
  );
  if (expired.length > 0) {
    return { ok: false, code: "RIGHTS_EXPIRED", evidenceIds: expired.map((d) => d.id) };
  }
  return { ok: false, code: "RIGHTS_MISSING", evidenceIds: relevant.map((d) => d.id) };
}

export function rightsGate(input: GateInput): GateResult {
  const on = asDate(input.evaluatedAt);
  const required = TIER_REQUIRED_RIGHTS[input.edition.tier];
  const evidence: string[] = [];

  for (const right of required) {
    const verdict = evaluateRight(right, input.territory, on, input.rights);
    if (!verdict.ok) {
      return result("rights", "blocked", verdict.code, verdict.evidenceIds, input.evaluatedAt, {
        unblockingAction:
          verdict.code === "RIGHTS_REFUSED"
            ? `The "${right}" right was refused for ${input.territory}. Renegotiate it, or drop to a tier that does not require it.`
            : verdict.code === "RIGHTS_EXPIRED"
              ? `Renew the "${right}" grant so its term covers ${on} in ${input.territory}.`
              : `Record a granted "${right}" declaration covering ${input.territory} on ${on}.`,
      });
    }
    evidence.push(...verdict.evidenceIds);
  }

  // Synthetic voice needs its own consent, recorded separately from the licence.
  if (required.includes("synthetic_voice")) {
    const consent = input.voiceConsents.filter(
      (c) => c.editionId === input.edition.id && c.state === "granted",
    );
    if (consent.length === 0) {
      return result(
        "rights",
        "blocked",
        "RIGHTS_NO_VOICE_CONSENT",
        input.voiceConsents.filter((c) => c.editionId === input.edition.id).map((c) => c.id),
        input.evaluatedAt,
        {
          unblockingAction:
            "Record a granted voice consent from the named subject, or produce this edition at a tier that does not use a synthetic voice.",
        },
      );
    }
    evidence.push(...consent.map((c) => c.id));
  }

  return result("rights", "pass", "RIGHTS_OK", evidence, input.evaluatedAt);
}

/* --------------------------------------------------------- clearance gate */

export function clearanceGate(input: GateInput): GateResult {
  const forEdition = input.clearances.filter((c) => c.editionId === input.edition.id);
  const byAsset = new Map(forEdition.map((c) => [c.sourceAssetId, c]));
  const courseAssets = input.sourceAssets.filter((a) => a.courseId === input.course.id);

  const undecided = courseAssets.filter((a) => {
    const c = byAsset.get(a.id);
    return c === undefined || c.status === "missing";
  });
  if (undecided.length > 0) {
    return result(
      "clearance",
      "blocked",
      "CLEARANCE_MISSING",
      undecided.map((a) => a.id),
      input.evaluatedAt,
      {
        unblockingAction: `Record a clearance decision for: ${undecided.map((a) => a.description).join("; ")}.`,
      },
    );
  }

  const unresolved = courseAssets
    .map((a) => byAsset.get(a.id))
    .filter(
      (c): c is AssetClearance =>
        c !== undefined && c.status === "replace" && (c.replacementPlan ?? "").trim() === "",
    );
  if (unresolved.length > 0) {
    return result(
      "clearance",
      "blocked",
      "CLEARANCE_UNRESOLVED",
      unresolved.map((c) => c.id),
      input.evaluatedAt,
      { unblockingAction: "Write a replacement plan for every asset marked for replacement." },
    );
  }

  return result(
    "clearance",
    "pass",
    "CLEARANCE_OK",
    courseAssets.map((a) => byAsset.get(a.id)?.id ?? a.id),
    input.evaluatedAt,
  );
}

/* ----------------------------------------------------------- channel gate */

export function channelGate(input: GateInput): GateResult {
  const on = asDate(input.evaluatedAt) as ISODate;
  const rule = input.channelPort({ channel: input.edition.channel, on });

  // FAIL CLOSED. This is a commit decision, not an import: with no rule on file
  // we do not know the channel accepts this tier, and guessing is how a
  // finished edition gets rejected at submission.
  if (rule === undefined) {
    return result("channel", "blocked", "CHANNEL_NO_RULE", [], input.evaluatedAt, {
      unblockingAction: `Record a channel eligibility rule for ${input.edition.channel} effective ${on}, or choose a channel that has one.`,
    });
  }

  const tier: ProductionTier = input.edition.tier;
  if (!rule.acceptedTiers.includes(tier)) {
    return result("channel", "blocked", "CHANNEL_TIER_REJECTED", [rule.id], input.evaluatedAt, {
      unblockingAction: `${input.edition.channel} accepts ${rule.acceptedTiers.join(", ")}. Raise the production tier or change channel.`,
      ruleSnapshotId: rule.id,
    });
  }

  return result("channel", "pass", "CHANNEL_OK", [rule.id], input.evaluatedAt, {
    ruleSnapshotId: rule.id,
  });
}

/* -------------------------------------------------------- compliance gate */

export function complianceGate(input: GateInput): GateResult {
  if (!input.course.regulatedClaims) {
    return result("compliance", "pass", "COMPLIANCE_OK", [], input.evaluatedAt);
  }
  const signed = input.signoffs.filter(
    (s) =>
      s.editionId === input.edition.id &&
      territoryMatches(s.territory, input.territory) &&
      s.reviewerName.trim() !== "",
  );
  if (signed.length === 0) {
    return result("compliance", "blocked", "COMPLIANCE_UNSIGNED", [], input.evaluatedAt, {
      unblockingAction: `Obtain a named reviewer sign-off on the regulated claims for ${input.territory}.`,
    });
  }
  return result(
    "compliance",
    "pass",
    "COMPLIANCE_OK",
    signed.map((s) => s.id),
    input.evaluatedAt,
  );
}

/* ----------------------------------------------------------- partner gate */

export function partnerGate(input: GateInput): GateResult {
  const usable = input.partners.filter((p) => p.contactable && p.locale === input.locale);
  if (usable.length === 0) {
    return result("partner", "blocked", "PARTNER_NONE", [], input.evaluatedAt, {
      unblockingAction: `Declare at least one contactable partner in ${input.locale}.`,
    });
  }
  return result(
    "partner",
    "pass",
    "PARTNER_OK",
    usable.map((p) => p.id),
    input.evaluatedAt,
  );
}

/* -------------------------------------------------------- shelf-life gate */

/**
 * SHELF-LIFE COMPARISON RULE — stated exactly, with no invented coefficients.
 *
 *   halfLifeMonths := DECAY_HALF_LIFE_MONTHS[course.decayClass]
 *   BLOCK  (SHELF_LIFE_SHORT)  iff  requiredPaybackMonths >  halfLifeMonths
 *   PASS   (SHELF_LIFE_OK)     iff  requiredPaybackMonths <= halfLifeMonths
 *
 * The comparison is strictly greater-than, so payback exactly at the half-life
 * passes: at the half-life the content still earns, by definition of a half-life.
 * Nothing is scaled, discounted or multiplied — the contract supplies one number
 * per decay class and the gate compares against it directly. Both operands are
 * plain month counts, never money, so no float ever touches a money path here.
 */
export function shelfLifeGate(input: GateInput): GateResult {
  const halfLife = DECAY_HALF_LIFE_MONTHS[input.course.decayClass];
  if (input.requiredPaybackMonths > halfLife) {
    return result("shelf_life", "blocked", "SHELF_LIFE_SHORT", [input.course.id], input.evaluatedAt, {
      unblockingAction: `Payback needs ${input.requiredPaybackMonths} months but ${input.course.decayClass}-decay content halves in ${halfLife}. Cut production cost, raise price, or pick slower-decaying content.`,
    });
  }
  return result("shelf_life", "pass", "SHELF_LIFE_OK", [input.course.id], input.evaluatedAt);
}

/* -------------------------------------------------------------- the report */

/** In the fixed order the contract lists them. */
const GATE_FNS: readonly ((i: GateInput) => GateResult)[] = [
  rightsGate,
  clearanceGate,
  channelGate,
  complianceGate,
  partnerGate,
  shelfLifeGate,
];

/**
 * Evaluate every gate. Committed editions only — a prospect gets an empty,
 * explicitly not-assessed report.
 */
export function evaluateGates(input: GateInput): GateEvaluation {
  if (input.stage !== "committed") {
    return {
      editionId: input.edition.id,
      stage: input.stage,
      evaluated: false,
      results: [],
      allPass: false,
      blockedCount: 0,
      note: PROSPECT_NOT_ASSESSED_NOTE,
    };
  }
  const results = GATE_FNS.map((fn) => fn(input));
  const blockedCount = results.filter((r) => r.status === "blocked").length;
  return {
    editionId: input.edition.id,
    stage: input.stage,
    evaluated: true,
    results,
    allPass: blockedCount === 0,
    blockedCount,
  };
}

/** The plain `GateReport` shape, for callers that only need the contract type. */
export function gateReport(input: GateInput): GateReport {
  const e = evaluateGates(input);
  return {
    editionId: e.editionId,
    results: e.results,
    allPass: e.allPass,
    blockedCount: e.blockedCount,
  };
}

/** The blocked results, in gate order. */
export const blockedGates = (report: GateReport): readonly GateResult[] =>
  report.results.filter((r) => r.status === "blocked");
