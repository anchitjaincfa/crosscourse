/**
 * The licence-scope matrix: right × territory × term × exclusivity, with state.
 *
 * The design job here is one thing only — make the MISSING CELL obvious, because
 * that cell is the reason the gate blocks. A required right that is not granted
 * gets the dominant treatment; a right the tier does not require is shown but
 * visually receded, so nobody reads "expired marketing excerpts" as the blocker
 * on an edition that does not need them.
 *
 * Hand-rolled rather than a `DataTable`: each right owns a group of declaration
 * rows, and sorting them independently would break the grouping that carries the
 * meaning.
 */
import { RIGHT_LABEL, type RightsState } from "@/contracts";
import { Badge, ProvenanceNote, date, dateRange } from "@/components/ui";
import type { RightsRow, TermStatus } from "@/composition/rights";
import { Attachment } from "./Attachment";

const STATE_COPY: Record<RightsState, { readonly label: string; readonly tone: "good" | "warn" | "bad" | "neutral" }> = {
  granted: { label: "Granted", tone: "good" },
  requested: { label: "Requested", tone: "warn" },
  not_requested: { label: "Not requested", tone: "neutral" },
  refused: { label: "Refused", tone: "bad" },
  expired: { label: "Expired", tone: "bad" },
};

const TERM_COPY: Record<TermStatus, string> = {
  active: "in term",
  expiring_soon: "term ends soon",
  ended: "term ended",
  not_yet_started: "term not started",
};

export function LicenseMatrix({
  rows,
  territory,
  evaluatedOn,
}: {
  readonly rows: readonly RightsRow[];
  readonly territory: string;
  readonly evaluatedOn: string;
}) {
  return (
    <div className="min-w-0 overflow-x-auto">
      <table className="w-full min-w-max border-collapse text-[12px]">
        <caption className="border-b border-line px-3 py-2 text-left text-[11px] text-ink-soft">
          Declared scope for territory <span className="font-mono">{territory}</span>, resolved on{" "}
          {date(evaluatedOn)}. A grant for another territory, or for a term that does not contain
          this date, does not count — it is shown so you can see it exists.
        </caption>
        <thead>
          <tr className="text-ink-soft">
            <th scope="col" className="border-b border-line px-3 py-1.5 text-left font-semibold">
              Right
            </th>
            <th scope="col" className="border-b border-line px-3 py-1.5 text-left font-semibold">
              Territory
            </th>
            <th scope="col" className="border-b border-line px-3 py-1.5 text-left font-semibold">
              Term
            </th>
            <th scope="col" className="border-b border-line px-3 py-1.5 text-left font-semibold">
              Exclusivity
            </th>
            <th scope="col" className="border-b border-line px-3 py-1.5 text-left font-semibold">
              State
            </th>
            <th scope="col" className="border-b border-line px-3 py-1.5 text-left font-semibold">
              Evidence and provenance
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <RightGroup key={row.right} row={row} territory={territory} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RightGroup({ row, territory }: { readonly row: RightsRow; readonly territory: string }) {
  const resolved = STATE_COPY[row.resolvedState];
  const span = Math.max(row.cells.length, 1);

  return (
    <>
      {row.cells.length === 0 ? (
        <tr className={row.blocking ? "border-b border-line bg-bad/5" : "border-b border-line"}>
          <th scope="row" className="px-3 py-1.5 text-left align-top">
            <RightName row={row} />
          </th>
          <td colSpan={4} className="px-3 py-1.5 align-top text-ink-soft">
            No declaration on file for this right in any territory.
          </td>
          <td className="px-3 py-1.5 align-top">
            {row.blocking ? (
              <span className="text-[12px] font-medium">
                This is the missing cell. Record a granted declaration covering{" "}
                <span className="font-mono">{territory}</span>.
              </span>
            ) : (
              <span className="text-[11px] text-ink-soft">
                Not required by this production tier.
              </span>
            )}
          </td>
        </tr>
      ) : (
        row.cells.map((cell, index) => {
          const deciding = row.decidingCell?.declarationId === cell.declarationId;
          const dominant = row.blocking && deciding;
          const state = STATE_COPY[cell.effectiveState];
          return (
            <tr
              key={cell.declarationId}
              className={[
                "border-b border-line",
                dominant ? "bg-bad/5" : "",
                row.required ? "" : "text-ink-soft",
              ].join(" ")}
            >
              {index === 0 && (
                <th scope="row" rowSpan={span} className="px-3 py-1.5 text-left align-top">
                  <RightName row={row} />
                </th>
              )}
              <td className="px-3 py-1.5 align-top">
                <span className="font-mono">{cell.territory}</span>
                {!cell.inTerritory && (
                  <p className="text-[11px] text-ink-soft">
                    does not cover <span className="font-mono">{territory}</span>
                  </p>
                )}
              </td>
              <td className="px-3 py-1.5 align-top whitespace-nowrap">
                {dateRange(cell.termFrom, cell.termTo)}
                <p className="text-[11px] text-ink-soft">
                  {TERM_COPY[cell.termStatus]}
                  {cell.termStatus === "expiring_soon" && ` · ${cell.daysToTermEnd} days left`}
                </p>
              </td>
              <td className="px-3 py-1.5 align-top">{cell.exclusive ? "Exclusive" : "Non-exclusive"}</td>
              <td className="px-3 py-1.5 align-top">
                <Badge tone={state.tone}>{state.label}</Badge>
                {cell.effectiveState !== cell.declaredState && (
                  <p className="text-[11px] text-ink-soft">
                    declared {STATE_COPY[cell.declaredState].label.toLowerCase()}; the term has ended
                  </p>
                )}
              </td>
              <td className="px-3 py-1.5 align-top">
                <Attachment attachment={cell.declaration.attachment} />
                <ProvenanceNote provenance={cell.declaration.provenance} />
              </td>
            </tr>
          );
        })
      )}
      {row.blocking && row.cells.length > 0 && (
        <tr className="border-b border-line bg-bad/5">
          <td colSpan={6} className="px-3 pb-2 text-[12px]">
            <span className="font-semibold text-bad">Blocking cell: </span>
            {RIGHT_LABEL[row.right]} resolves to{" "}
            <span className="font-medium">{resolved.label.toLowerCase()}</span> for{" "}
            <span className="font-mono">{territory}</span>. This production tier requires it, so the
            rights gate blocks here.
          </td>
        </tr>
      )}
    </>
  );
}

function RightName({ row }: { readonly row: RightsRow }) {
  return (
    <div className="min-w-0">
      <span className={row.required ? "font-semibold" : "font-medium"}>{RIGHT_LABEL[row.right]}</span>
      <p className="mt-0.5 text-[11px] font-normal text-ink-soft">
        {row.required ? "Required by this tier" : "Declared, not required"}
      </p>
    </div>
  );
}
