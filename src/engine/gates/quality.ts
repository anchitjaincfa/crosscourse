/**
 * Crosscourse — production quality checks.
 *
 * ONLY COMPUTABLE CHECKS SHIP. "Semantic drift" and "cultural adequacy" scoring
 * were deleted in review as unmeasurable from metadata, and they are not
 * reintroduced here under any other name: nothing below infers meaning,
 * adequacy, naturalness or tone. Every check either measures a duration, counts
 * a string, divides two counts, or reports that a human has not yet signed.
 *
 * The actual quality bar is `native_reviewer_signoff` — a HUMAN gate. It is
 * `pending` until a named reviewer signs, and `pending` refuses launch.
 */
import {
  FORBIDDEN_CLAIMS_SCOPE_NOTE,
  type QualityCheckResult,
  type SourceAsset,
  type AssetClearance,
} from "@/contracts";

/* ------------------------------------------------------------ timing fit */

export interface TimingSegment {
  readonly id: string;
  /** Duration of the English source segment. */
  readonly sourceSeconds: number;
  /** Room the edit actually leaves for the dubbed line. */
  readonly slotSeconds: number;
}

export interface TimingFitInput {
  /** `LocaleMarket.expansionFactor` — pt-BR ~1.15, es ~1.22. */
  readonly expansionFactor: number;
  readonly segments: readonly TimingSegment[];
  /** Overrun ratio at or below which the fit is clean. Default 1.05. */
  readonly warnThreshold?: number;
  /** Overrun ratio above which the fit fails. Default 1.15. */
  readonly failThreshold?: number;
}

export const TIMING_WARN_THRESHOLD = 1.05;
export const TIMING_FAIL_THRESHOLD = 1.15;

/**
 * Overrun ratio = (expansionFactor * sourceSeconds) / slotSeconds, per segment.
 * The reported measurement is the WORST segment: a dub is only as good as its
 * longest overrun, and averaging hides exactly the lines that break.
 */
export function timingFit(input: TimingFitInput): QualityCheckResult {
  const warn = input.warnThreshold ?? TIMING_WARN_THRESHOLD;
  const fail = input.failThreshold ?? TIMING_FAIL_THRESHOLD;
  if (input.segments.length === 0) {
    return {
      kind: "timing_fit",
      status: "pending",
      threshold: warn,
      detail: "No timed segments supplied, so timing fit cannot be measured yet.",
      findings: [],
    };
  }
  const ratios = input.segments.map((s) => ({
    id: s.id,
    ratio: s.slotSeconds > 0 ? (input.expansionFactor * s.sourceSeconds) / s.slotSeconds : Infinity,
  }));
  let worst = { id: "", ratio: -1 };
  for (const r of ratios) if (r.ratio > worst.ratio) worst = r;
  const over = ratios.filter((r) => r.ratio > warn);
  const status = worst.ratio > fail ? "fail" : worst.ratio > warn ? "warn" : "pass";
  return {
    kind: "timing_fit",
    status,
    measured: worst.ratio,
    threshold: warn,
    detail:
      `Worst overrun ratio ${worst.ratio.toFixed(3)} on segment ${worst.id} ` +
      `(expansion ${input.expansionFactor}); warn above ${warn}, fail above ${fail}. ` +
      `${over.length} of ${input.segments.length} segments overrun.`,
    findings: over.map((r) => `${r.id}: ${r.ratio.toFixed(3)}`),
  };
}

/* -------------------------------------------------- glossary consistency */

export interface TranslatedSegment {
  readonly id: string;
  readonly sourceText: string;
  readonly translatedText: string;
}

/**
 * A violation is a MECHANICAL mismatch: the source segment uses a glossary term
 * and the translation does not contain the approved rendering of it. This counts
 * strings. It does not judge whether some other rendering is better.
 */
export function glossaryConsistency(
  glossary: Readonly<Record<string, string>>,
  segments: readonly TranslatedSegment[],
): QualityCheckResult {
  const terms = Object.entries(glossary);
  const offending = new Map<string, { approved: string; ids: string[] }>();
  let violations = 0;

  for (const segment of segments) {
    const source = segment.sourceText.toLowerCase();
    const translated = segment.translatedText.toLowerCase();
    for (const [term, approved] of terms) {
      if (!source.includes(term.toLowerCase())) continue;
      if (translated.includes(approved.toLowerCase())) continue;
      violations += 1;
      const entry = offending.get(term) ?? { approved, ids: [] };
      entry.ids.push(segment.id);
      offending.set(term, entry);
    }
  }

  return {
    kind: "glossary_consistency",
    status: violations === 0 ? "pass" : violations <= 2 ? "warn" : "fail",
    measured: violations,
    threshold: 0,
    detail:
      `${violations} glossary violation(s) across ${segments.length} segment(s) and ` +
      `${terms.length} approved term(s). A violation is an approved term rendered differently.`,
    findings: [...offending.entries()].map(
      ([term, e]) => `${term} -> expected "${e.approved}" in ${e.ids.join(", ")}`,
    ),
  };
}

/* ------------------------------------------------ clearance completeness */

export const CLEARANCE_WARN_SHARE = 0.8;

/** Share of the course's source assets that carry a clearance decision. */
export function clearanceCompleteness(
  sourceAssets: readonly SourceAsset[],
  clearances: readonly AssetClearance[],
): QualityCheckResult {
  const decided = new Set(
    clearances.filter((c) => c.status !== "missing").map((c) => c.sourceAssetId),
  );
  const total = sourceAssets.length;
  const covered = sourceAssets.filter((a) => decided.has(a.id));
  const share = total === 0 ? 1 : covered.length / total;
  const undecided = sourceAssets.filter((a) => !decided.has(a.id));
  return {
    kind: "clearance_completeness",
    status: share >= 1 ? "pass" : share >= CLEARANCE_WARN_SHARE ? "warn" : "fail",
    measured: share,
    threshold: 1,
    detail: `${covered.length} of ${total} source assets have a clearance decision.`,
    findings: undecided.map((a) => `${a.id}: ${a.description}`),
  };
}

/* -------------------------------------------------- forbidden-claims scan */

/**
 * KEYWORD LISTS. Plain strings, matched case-insensitively. This is the whole
 * mechanism; there is no model, no embedding and no inference behind it.
 */
export const FORBIDDEN_CLAIM_KEYWORDS: Readonly<Record<string, readonly string[]>> = {
  income_guarantee: [
    "guaranteed income",
    "guaranteed return",
    "guaranteed profit",
    "guaranteed results",
    "risk-free",
    "risk free",
    "double your money",
    "make money fast",
    "renda garantida",
    "lucro garantido",
    "ganho garantido",
  ],
  certification_claim: [
    "officially certified",
    "official certification",
    "accredited by",
    "government approved",
    "state licensed",
    "certificado oficial",
    "reconhecido pelo mec",
  ],
  regulated_advice: [
    "investment advice",
    "financial advice",
    "tax advice",
    "legal advice",
    "medical advice",
    "will cure",
    "cures your",
    "diagnose your",
    "treatment plan",
    "conselho financeiro",
    "orientacao medica",
  ],
};

/**
 * Keyword-level scan only.
 *
 * A hit is a WARN, never a fail: this scan matches strings and cannot tell a
 * forbidden promise from a sentence that quotes one in order to refute it. It
 * has no authority to block a launch on its own — `native_reviewer_signoff` is
 * the blocking bar, exactly as FORBIDDEN_CLAIMS_SCOPE_NOTE says.
 */
export function forbiddenClaimsKeyword(
  texts: readonly { readonly id: string; readonly text: string }[],
): QualityCheckResult {
  const findings: string[] = [];
  for (const item of texts) {
    const haystack = item.text.toLowerCase();
    for (const [category, phrases] of Object.entries(FORBIDDEN_CLAIM_KEYWORDS)) {
      for (const phrase of phrases) {
        if (haystack.includes(phrase)) findings.push(`${item.id}: ${category}: "${phrase}"`);
      }
    }
  }
  return {
    kind: "forbidden_claims_keyword",
    status: findings.length === 0 ? "pass" : "warn",
    measured: findings.length,
    threshold: 0,
    detail: `${findings.length} keyword hit(s) across ${texts.length} text(s). ${FORBIDDEN_CLAIMS_SCOPE_NOTE}`,
    findings,
  };
}

/* ------------------------------------------------- native reviewer signoff */

export interface ReviewerSignoff {
  readonly reviewerName?: string;
  readonly signedAt?: string;
  readonly note?: string;
}

/**
 * THE HUMAN GATE. `pending` until a NAMED reviewer has signed. This, not a
 * score, is the quality bar for everything a metadata check cannot see.
 */
export function nativeReviewerSignoff(signoff: ReviewerSignoff | undefined): QualityCheckResult {
  const named = (signoff?.reviewerName ?? "").trim();
  const signedAt = (signoff?.signedAt ?? "").trim();
  if (named === "" || signedAt === "") {
    return {
      kind: "native_reviewer_signoff",
      status: "pending",
      detail:
        "Awaiting sign-off from a named native reviewer. This is a human gate: no " +
        "computed check substitutes for it, and launch is refused until it is signed.",
      findings: named === "" ? ["no named reviewer"] : ["reviewer named but not signed"],
    };
  }
  return {
    kind: "native_reviewer_signoff",
    status: "pass",
    detail: `Signed off by ${named} on ${signedAt}.${signoff?.note ? ` ${signoff.note}` : ""}`,
    findings: [],
  };
}
