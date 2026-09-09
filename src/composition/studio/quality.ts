/**
 * Production quality checks, assembled for one edition.
 *
 * ONLY COMPUTABLE CHECKS EXIST, and each one's limit is carried WITH it rather
 * than in a footnote, because a check whose scope is invisible reads as a
 * verdict. Three rules govern this module:
 *
 *  1. A check with no inputs is NOT a pass. `glossary_consistency` over zero
 *     approved terms returns "0 violations", and rendering that as green is a
 *     false clean bill. Such checks are moved to `unmeasured` with the reason
 *     stated, and they are excluded from launch readiness — an excluded check is
 *     an unanswered question, and the readiness panel says how many there are.
 *  2. `forbidden_claims_keyword` WARNS. It matches strings; it cannot tell a
 *     forbidden promise from a sentence quoting one to refute it. It never
 *     blocks and it is never presented as a compliance verdict.
 *  3. `native_reviewer_signoff` is the actual quality bar. It is `pending` until
 *     a NAMED reviewer signs, and pending refuses launch.
 */
import {
  FORBIDDEN_CLAIMS_SCOPE_NOTE,
  QUALITY_CHECK_LABEL,
  type AssetClearance,
  type ComplianceSignoff,
  type Course,
  type Edition,
  type LocaleMarket,
  type PipelineStage,
  type ProductionTier,
  type QualityCheckKind,
  type QualityCheckResult,
  type SourceAsset,
} from "@/contracts";
import {
  TIMING_FAIL_THRESHOLD,
  TIMING_WARN_THRESHOLD,
  clearanceCompleteness,
  forbiddenClaimsKeyword,
  glossaryConsistency,
  nativeReviewerSignoff,
  timingFit,
  type TranslatedSegment,
} from "@/engine/gates/quality";

/** A check plus the two things a reader needs to judge it: scope and inputs. */
export interface StudioQualityCheck {
  readonly kind: QualityCheckKind;
  readonly label: string;
  readonly result: QualityCheckResult;
  /** What this check can see, and what it cannot. Always rendered. */
  readonly scopeNote: string;
  /** Exactly which inputs it read, named. */
  readonly inputNote: string;
  /** True only for the keyword scan: it warns, it never blocks. */
  readonly advisoryOnly: boolean;
}

/** A check that could not run, and the reason — never dressed up as a pass. */
export interface UnmeasuredQualityCheck {
  readonly kind: QualityCheckKind;
  readonly label: string;
  readonly reason: string;
}

export interface QualityAssessment {
  /** Checks that actually ran. These, and only these, feed launch readiness. */
  readonly checks: readonly StudioQualityCheck[];
  readonly unmeasured: readonly UnmeasuredQualityCheck[];
}

/** Tiers that produce a dubbed audio track, and therefore have a timing fit. */
const DUBBED_TIERS: readonly ProductionTier[] = ["ai_dub", "localized_assets"];

export interface QualityInput {
  readonly edition: Edition;
  readonly course: Course | undefined;
  readonly market: LocaleMarket | undefined;
  readonly stages: readonly PipelineStage[];
  readonly sourceAssets: readonly SourceAsset[];
  readonly clearances: readonly AssetClearance[];
  readonly signoff: ComplianceSignoff | undefined;
  /** Approved term -> approved rendering. The corpus records none today. */
  readonly glossary: Readonly<Record<string, string>>;
  readonly translatedSegments: readonly TranslatedSegment[];
  /** Every recorded text this edition owns, named so the scan's scope is legible. */
  readonly scannedTexts: readonly { readonly id: string; readonly text: string }[];
}

/* ------------------------------------------------------------- timing fit */

/**
 * Programme-level timing fit.
 *
 * A dub has to fit a video that already exists, so the slot is the source
 * runtime and the dubbed script is that runtime multiplied by the locale's
 * declared `expansionFactor` — Spanish and Portuguese run roughly a fifth
 * longer than English, which is why an AI dub overruns.
 *
 * THE LIMIT, stated on screen: the corpus records no per-segment timings, so
 * this is one whole-programme segment rather than the worst line. It is the
 * unmitigated script expansion; compressing it is what the `timing_fit`
 * production stage is for, and no retimed durations are recorded to re-measure
 * against.
 */
export function timingFitCheck(input: QualityInput): StudioQualityCheck | UnmeasuredQualityCheck {
  const label = QUALITY_CHECK_LABEL.timing_fit;
  if (!DUBBED_TIERS.includes(input.edition.tier)) {
    return {
      kind: "timing_fit",
      label,
      reason:
        "This edition is not dubbed, so there is no dubbed script to fit against the source " +
        "video. Timing fit applies to the AI-dub tiers only.",
    };
  }
  const market = input.market;
  const course = input.course;
  if (market === undefined || course === undefined) {
    return {
      kind: "timing_fit",
      label,
      reason: "No locale market or source course is on file, so no expansion factor and no runtime to measure.",
    };
  }
  const seconds = Math.round(course.runtimeMinutes * 60);
  const ratio = market.expansionFactor;
  /* The arithmetic and both thresholds belong to the engine. This composes one
     whole-programme segment and reads the verdict back; it does not re-derive
     "warn above 1.05, fail above 1.15" here, because two copies of a threshold
     is how two surfaces come to disagree about the same edition. */
  const result: QualityCheckResult = timingFit({
    expansionFactor: ratio,
    segments: [{ id: "whole-programme", sourceSeconds: seconds, slotSeconds: seconds }],
  });
  return {
    kind: "timing_fit",
    label,
    result,
    scopeNote:
      `Warns above ${TIMING_WARN_THRESHOLD.toFixed(2)}× and fails above ` +
      `${TIMING_FAIL_THRESHOLD.toFixed(2)}×. Measured at PROGRAMME level, not per line. ` +
      "The corpus records no per-segment timings, " +
      "so this is the unmitigated expansion of the whole script against the whole video — the " +
      "worst individual line will be worse. Compressing the script is what the timing-fit " +
      "production stage does; no retimed durations are recorded to re-measure against.",
    inputNote:
      `Source runtime ${Math.round(course.runtimeMinutes)} min (${seconds}s slot) · ` +
      `${market.displayName} expansion factor ${ratio} (a declared house assumption, not a measurement).`,
    advisoryOnly: false,
  };
}

/* ---------------------------------------------------- glossary consistency */

export function glossaryCheck(input: QualityInput): StudioQualityCheck | UnmeasuredQualityCheck {
  const label = QUALITY_CHECK_LABEL.glossary_consistency;
  const terms = Object.keys(input.glossary).length;
  if (terms === 0 || input.translatedSegments.length === 0) {
    const stage = input.stages.find((s) => s.kind === "glossary");
    return {
      kind: "glossary_consistency",
      label,
      reason:
        `No approved glossary and no translated segments are recorded for this edition ` +
        `(${terms} approved term(s), ${input.translatedSegments.length} segment(s)), so there is ` +
        `nothing to compare. Reporting zero violations here would be a false pass rather than a ` +
        `clean check.` +
        (stage === undefined ? "" : ` The glossary stage is ${stage.status.replace(/_/g, " ")}.`),
    };
  }
  const result = glossaryConsistency(input.glossary, input.translatedSegments);
  return {
    kind: "glossary_consistency",
    label,
    result,
    scopeNote:
      "A violation is a MECHANICAL mismatch: the source segment uses an approved term and the " +
      "translation does not contain its approved rendering. It counts strings; it does not judge " +
      "whether some other rendering is better.",
    inputNote: `${terms} approved term(s) across ${input.translatedSegments.length} translated segment(s).`,
    advisoryOnly: false,
  };
}

/* -------------------------------------------------- clearance completeness */

export function clearanceCheck(input: QualityInput): StudioQualityCheck | UnmeasuredQualityCheck {
  const label = QUALITY_CHECK_LABEL.clearance_completeness;
  if (input.sourceAssets.length === 0) {
    return {
      kind: "clearance_completeness",
      label,
      reason:
        "No third-party source assets are recorded inside this course, so there is no clearance " +
        "share to compute. That is an absence of recorded assets, not evidence that none exist.",
    };
  }
  const result = clearanceCompleteness(input.sourceAssets, input.clearances);
  return {
    kind: "clearance_completeness",
    label,
    result,
    scopeNote:
      "Counts DECISIONS, not outcomes: an asset marked for replacement counts as decided. Whether " +
      "a clearance is legally sufficient is not a question this product answers.",
    inputNote: `${input.sourceAssets.length} recorded source asset(s), ${input.clearances.length} clearance record(s).`,
    advisoryOnly: false,
  };
}

/* --------------------------------------------------- forbidden-claims scan */

export function forbiddenClaimsCheck(
  input: QualityInput,
): StudioQualityCheck | UnmeasuredQualityCheck {
  const label = QUALITY_CHECK_LABEL.forbidden_claims_keyword;
  if (input.scannedTexts.length === 0) {
    return {
      kind: "forbidden_claims_keyword",
      label,
      reason: "No recorded text for this edition, so the keyword scan had nothing to read.",
    };
  }
  const result = forbiddenClaimsKeyword(input.scannedTexts);
  return {
    kind: "forbidden_claims_keyword",
    label,
    result,
    scopeNote: FORBIDDEN_CLAIMS_SCOPE_NOTE,
    inputNote:
      `Scanned ${input.scannedTexts.length} recorded text(s): ${input.scannedTexts
        .map((t) => t.id)
        .join(", ")}. Store copy and the finished script are not recorded in this corpus, so the ` +
      `marketing surface that most often carries a forbidden claim was NOT scanned.`,
    advisoryOnly: true,
  };
}

/* ------------------------------------------------- native reviewer signoff */

export function signoffCheck(input: QualityInput): StudioQualityCheck {
  const signoff = input.signoff;
  const result = nativeReviewerSignoff(
    signoff === undefined
      ? undefined
      : { reviewerName: signoff.reviewerName, signedAt: signoff.signedAt, note: signoff.note },
  );
  return {
    kind: "native_reviewer_signoff",
    label: QUALITY_CHECK_LABEL.native_reviewer_signoff,
    result,
    scopeNote:
      "THE QUALITY BAR. A human gate: it is pending until a NAMED reviewer signs, and no computed " +
      "check substitutes for it. An anonymous sign-off is not a sign-off. It records a declaration; " +
      "it is not a legal or regulatory determination.",
    inputNote:
      signoff === undefined
        ? "No sign-off recorded for this edition."
        : `${signoff.reviewerName}, territory ${signoff.territory}, signed ${signoff.signedAt.slice(0, 10)}.`,
    advisoryOnly: false,
  };
}

/* ------------------------------------------------------------- assembly */

const isMeasured = (
  c: StudioQualityCheck | UnmeasuredQualityCheck,
): c is StudioQualityCheck => "result" in c;

/** Every check for one edition, in the contract's own order. */
export function assessQuality(input: QualityInput): QualityAssessment {
  const all: readonly (StudioQualityCheck | UnmeasuredQualityCheck)[] = [
    timingFitCheck(input),
    glossaryCheck(input),
    clearanceCheck(input),
    forbiddenClaimsCheck(input),
    signoffCheck(input),
  ];
  return {
    checks: all.filter(isMeasured),
    unmeasured: all.filter((c): c is UnmeasuredQualityCheck => !isMeasured(c)),
  };
}

/** The results launch readiness consumes. Unmeasured checks are not among them. */
export const measuredResults = (
  assessment: QualityAssessment,
): readonly QualityCheckResult[] => assessment.checks.map((c) => c.result);
