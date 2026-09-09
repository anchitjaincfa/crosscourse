/**
 * The third-party asset manifest.
 *
 * "The seller owns the course" says nothing about the stock photo in slide 12,
 * the music bed under the intro, or the guest who appeared for eleven minutes
 * under a personal handshake. The assets whose `sublicensable` is `no` or
 * `unknown` are the interesting ones, and `unknown` is a decision the operator
 * still owes — never a yes.
 *
 * An asset marked for replacement with no replacement plan is UNRESOLVED, not
 * cleared. So is an asset with no clearance row at all: absence of a decision is
 * not a clearance.
 */
import { Badge, ProvenanceNote, humanize } from "@/components/ui";
import type { ClearanceRow, ClearanceState } from "@/composition/rights";

const STATE_COPY: Record<
  ClearanceState,
  { readonly label: string; readonly tone: "good" | "warn" | "bad" | "neutral"; readonly body: string }
> = {
  cleared: {
    label: "Cleared",
    tone: "good",
    body: "The operator recorded a clearance decision for this asset.",
  },
  planned_replacement: {
    label: "Replace — plan on file",
    tone: "warn",
    body: "Not cleared. It is scheduled to be swapped out, and the plan is written down.",
  },
  unresolved: {
    label: "Replace — no plan",
    tone: "bad",
    body: "Marked for replacement with no replacement plan. That is unresolved, not cleared.",
  },
  undecided: {
    label: "No decision",
    tone: "bad",
    body: "No clearance decision has been taken. Absence of a decision is not a clearance.",
  },
};

const SUBLICENSABLE_COPY: Record<
  "yes" | "no" | "unknown",
  { readonly label: string; readonly tone: "good" | "warn" | "bad" }
> = {
  yes: { label: "Sublicensable", tone: "good" },
  no: { label: "Not sublicensable", tone: "bad" },
  unknown: { label: "Sublicensability unknown", tone: "warn" },
};

export function AssetManifest({ rows }: { readonly rows: readonly ClearanceRow[] }) {
  if (rows.length === 0) {
    return (
      <p className="px-3 py-4 text-[12px] text-ink-soft">
        No third-party assets are recorded against this course. That is a statement about the
        catalogue record, not a finding that the course contains none.
      </p>
    );
  }

  return (
    <div className="min-w-0 overflow-x-auto">
      <table className="w-full min-w-max border-collapse text-[12px]">
        <caption className="border-b border-line px-3 py-2 text-left text-[11px] text-ink-soft">
          Every third-party asset recorded on the source course, with its clearance decision for
          this edition. Assets that are not sublicensable, or whose sublicensability is unknown, are
          listed first.
        </caption>
        <thead>
          <tr className="text-ink-soft">
            <th scope="col" className="border-b border-line px-3 py-1.5 text-left font-semibold">
              Asset
            </th>
            <th scope="col" className="border-b border-line px-3 py-1.5 text-left font-semibold">
              Kind
            </th>
            <th scope="col" className="border-b border-line px-3 py-1.5 text-left font-semibold">
              Sublicensable
            </th>
            <th scope="col" className="border-b border-line px-3 py-1.5 text-left font-semibold">
              Clearance
            </th>
            <th scope="col" className="border-b border-line px-3 py-1.5 text-left font-semibold">
              Replacement plan and provenance
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const state = STATE_COPY[row.state];
            const sub = SUBLICENSABLE_COPY[row.asset.sublicensable];
            return (
              <tr
                key={row.asset.id}
                className={`border-b border-line last:border-b-0 ${row.blocking ? "bg-bad/5" : ""}`}
              >
                <th scope="row" className="px-3 py-1.5 text-left align-top font-normal">
                  <span className="font-medium">{row.asset.description}</span>
                  <p className="font-mono text-[11px] text-ink-soft">{row.asset.id}</p>
                </th>
                <td className="px-3 py-1.5 align-top">{humanize(row.asset.kind)}</td>
                <td className="px-3 py-1.5 align-top">
                  <Badge tone={sub.tone}>{sub.label}</Badge>
                </td>
                <td className="px-3 py-1.5 align-top">
                  <Badge tone={state.tone}>{state.label}</Badge>
                  <p className="mt-0.5 max-w-xs text-[11px] text-ink-soft">{state.body}</p>
                </td>
                <td className="px-3 py-1.5 align-top">
                  {row.clearance?.replacementPlan !== undefined &&
                  row.clearance.replacementPlan.trim() !== "" ? (
                    <p className="max-w-md text-[12px]">{row.clearance.replacementPlan}</p>
                  ) : row.state === "unresolved" ? (
                    <p className="max-w-md text-[12px] font-medium">
                      No replacement plan is written down. Until one is, this asset is unresolved.
                    </p>
                  ) : null}
                  {row.clearance !== undefined && (
                    <ProvenanceNote provenance={row.clearance.provenance} />
                  )}
                  {row.clearance === undefined && (
                    <p className="text-[11px] text-ink-soft">No clearance record exists.</p>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
