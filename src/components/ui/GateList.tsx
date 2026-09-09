/**
 * Feasibility gates, rendered as what they are: boolean and blocking.
 *
 * Decision supported: "can this edition ship at all". This component NEVER
 * renders a score, a percentage or a progress bar. A gate that becomes 83%
 * satisfied is a gate that has been mixed into a ranking, and mixing a blocker
 * into a ranking double-counts it — the specific error this product's design
 * was corrected to avoid. Blocked gates are visually dominant and sort first,
 * because the blocked one is the only one you can act on.
 */
import { GATE_LABEL, GATE_QUESTION, type GateResult } from "@/contracts";
import { Badge, StatusDot } from "./Primitives";

export interface GateListProps {
  readonly results: readonly GateResult[];
  /** Prospects are never gated; pass the stage so the copy stays honest. */
  readonly stage?: "prospect" | "committed";
}

export function GateList({ results, stage = "committed" }: GateListProps) {
  if (stage === "prospect") {
    return (
      <p className="rounded border border-line px-3 py-2 text-[12px] text-ink-soft">
        Gates are evaluated at commit only. Blocking the top of the funnel would destroy the
        screening tool, so a prospect is never gated.
      </p>
    );
  }

  const ordered = [...results].sort((a, b) => {
    if (a.status === b.status) return 0;
    return a.status === "blocked" ? -1 : 1;
  });
  const blocked = ordered.filter((r) => r.status === "blocked").length;

  return (
    <div className="flex flex-col gap-2">
      <p className="text-[12px] text-ink-soft">
        {blocked === 0
          ? `All ${ordered.length} gates pass. Gates are boolean; none of them feeds a ranking number.`
          : `${blocked} of ${ordered.length} gates blocked. Every one must pass before launch.`}
      </p>
      <ul className="flex flex-col gap-2">
        {ordered.map((result) => (
          <GateRow key={`${result.gate}-${result.evaluatedAt}`} result={result} />
        ))}
      </ul>
    </div>
  );
}

function GateRow({ result }: { readonly result: GateResult }) {
  const isBlocked = result.status === "blocked";
  return (
    <li
      className={[
        "rounded border px-3 py-2",
        isBlocked ? "border-bad bg-bad/5" : "border-line",
      ].join(" ")}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <StatusDot tone={isBlocked ? "bad" : "good"} label={isBlocked ? "Blocked" : "Pass"} />
          <span className={isBlocked ? "text-[13px] font-semibold" : "text-[13px] font-medium"}>
            {GATE_LABEL[result.gate]}
          </span>
        </div>
        <Badge tone="neutral" title="Reason code from the shared registry">
          {result.reasonCode}
        </Badge>
      </div>

      <p className="mt-1 text-[11px] text-ink-soft">{GATE_QUESTION[result.gate]}</p>
      <p className={isBlocked ? "mt-1 text-[12px] font-medium" : "mt-1 text-[12px] text-ink-soft"}>
        {result.reason}
      </p>

      {result.unblockingAction !== undefined && (
        <p className="mt-1.5 text-[12px]">
          <span className="font-semibold text-accent">To unblock: </span>
          <span>{result.unblockingAction}</span>
        </p>
      )}

      {result.evidenceIds.length > 0 && (
        <p className="mt-1.5 font-mono text-[11px] text-ink-soft">
          Evidence: {result.evidenceIds.join(", ")}
        </p>
      )}
    </li>
  );
}
