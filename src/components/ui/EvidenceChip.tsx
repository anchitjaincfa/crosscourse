/**
 * An A–D evidence grade, attached to ONE input.
 *
 * Decision supported: "why is this interval that wide". The grade is not a
 * badge of quality sitting next to a confident-looking number; it is the thing
 * that mechanically set this input's distribution width. There is deliberately
 * NO aggregate grade for an opportunity — feeding one back into the
 * distributions would be circular — so this component REQUIRES the label of the
 * input it belongs to.
 */
import { GRADE_KAPPA, GRADE_PERT_SPREAD, type EvidenceGrade, type Provenance } from "@/contracts";
import { gradeEffect } from "./format";
import { ProvenanceNote } from "./Notes";

const GRADE_TONE: Record<EvidenceGrade, string> = {
  A: "border-good text-good",
  B: "border-accent text-accent",
  C: "border-warn text-warn",
  D: "border-bad text-bad",
};

export interface EvidenceChipProps {
  readonly grade: EvidenceGrade;
  /** The input this grade belongs to. Never an opportunity or an edition. */
  readonly inputLabel: string;
  readonly provenance?: Provenance;
  /** `rate` inputs widen via kappa; the others widen via the PERT spread. */
  readonly widthMechanism?: "kappa" | "spread";
}

export function EvidenceChip({
  grade,
  inputLabel,
  provenance,
  widthMechanism = "spread",
}: EvidenceChipProps) {
  const mechanism =
    widthMechanism === "kappa"
      ? `Beta concentration κ = ${GRADE_KAPPA[grade]} (lower κ, wider interval).`
      : `PERT spread multiplier ×${GRADE_PERT_SPREAD[grade].toFixed(1)} on the declared low–high band.`;

  return (
    <details className="group inline-block align-middle">
      <summary
        title={gradeEffect(grade)}
        className={`inline-flex cursor-pointer list-none items-center gap-1 rounded-sm border px-1.5 py-px text-[10px] font-semibold tracking-wider ${GRADE_TONE[grade]}`}
      >
        <span>{grade}</span>
        <span className="font-normal normal-case opacity-70">evidence</span>
      </summary>
      <div className="mt-1.5 max-w-xs rounded border border-line bg-panel p-2 text-[11px] leading-4 text-ink-soft">
        <p className="text-ink">
          <span className="font-semibold">{inputLabel}</span> — grade {grade}.
        </p>
        <p className="mt-1">{gradeEffect(grade)}</p>
        <p className="mt-1">{mechanism}</p>
        {provenance !== undefined && (
          <div className="mt-1.5">
            <ProvenanceNote provenance={provenance} />
          </div>
        )}
      </div>
    </details>
  );
}
