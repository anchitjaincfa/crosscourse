/**
 * Provenance, rule sourcing, and refusals.
 *
 * Decision supported: "should I believe this number, and did my write land".
 * These three components are the antidote to authority theater — a demo that
 * looks like it is making determinations it is not entitled to make.
 */
import { REFUSAL_REASONS, type Provenance, type ProvenanceKind, type RuleSource, type WriteOutcome } from "@/contracts";
import { date, humanize, integer } from "./format";

const KIND_COPY: Record<ProvenanceKind, string> = {
  observed: "Observed",
  declared: "Declared by the operator",
  default: "Product default",
};

/**
 * Renders where a declared number came from. Use it EVERYWHERE a declared
 * number appears: a figure with no visible provenance reads as a measurement.
 */
export function ProvenanceNote({
  provenance,
  compact = false,
}: {
  readonly provenance: Provenance;
  readonly compact?: boolean;
}) {
  const { kind, sourceUrl, sourceAsOf, sampleSize, note } = provenance;
  return (
    <p className={`text-[11px] leading-4 text-ink-soft ${compact ? "inline" : "block"}`}>
      <span className="font-medium">{KIND_COPY[kind]}</span>
      <span> · as of {date(sourceAsOf)}</span>
      {sampleSize !== undefined && <span> · n = {integer(sampleSize)}</span>}
      {sourceUrl !== undefined && (
        <>
          {" · "}
          <a
            href={sourceUrl}
            target="_blank"
            rel="noreferrer"
            className="underline decoration-dotted hover:text-accent"
          >
            source
          </a>
        </>
      )}
      {note !== undefined && <span className="block">{note}</span>}
    </p>
  );
}

const STATUS_COPY: Record<RuleSource["status"], { readonly label: string; readonly warn: boolean; readonly body: string }> = {
  verified: {
    label: "Verified",
    warn: false,
    body: "Recorded from published platform policy at the date shown.",
  },
  unverified: {
    label: "Unverified",
    warn: true,
    body: "This rule row has not been checked against published policy. Do not rely on it.",
  },
  inferred: {
    label: "Inferred",
    warn: true,
    body: "This rule row was inferred from adjacent policy, not read from it. Do not rely on it.",
  },
};

/**
 * Renders the source behind a platform rule. An unverified or inferred row says
 * so on its face: presenting an uncertain rule as authority is exactly how a
 * settlement quote becomes a false promise.
 */
export function RuleSourceNote({ source }: { readonly source: RuleSource }) {
  const status = STATUS_COPY[source.status];
  return (
    <div
      className={[
        "rounded border px-2.5 py-1.5 text-[11px] leading-4",
        status.warn ? "border-warn text-ink" : "border-line text-ink-soft",
      ].join(" ")}
    >
      <p className="flex flex-wrap items-center gap-x-2">
        <span
          className={[
            "rounded-sm border px-1.5 py-px text-[10px] font-semibold uppercase tracking-wider",
            status.warn ? "border-warn text-warn" : "border-line text-ink-soft",
          ].join(" ")}
        >
          {status.label}
        </span>
        <span>Rule as of {date(source.asOf)}</span>
        <a
          href={source.url}
          target="_blank"
          rel="noreferrer"
          className="underline decoration-dotted hover:text-accent"
        >
          {source.url}
        </a>
      </p>
      <p className="mt-1 text-ink-soft">{status.body}</p>
      {source.note !== undefined && <p className="mt-1 text-ink-soft">{source.note}</p>}
    </div>
  );
}

/**
 * A refused write, made visible.
 *
 * This deployment may run with no database. In that case a write is REFUSED
 * with a reason from the shared registry — it is never silently accepted and
 * dropped. Render this wherever a write outcome comes back.
 */
export function RefusalNotice({
  outcome,
  action,
}: {
  readonly outcome: WriteOutcome<unknown>;
  /** What the operator was trying to do, e.g. "Commit opportunity". */
  readonly action?: string;
}) {
  if (outcome.ok) return null;
  return (
    <div role="alert" className="rounded border border-bad bg-bad/5 px-3 py-2">
      <p className="flex flex-wrap items-center gap-2 text-[12px] font-semibold">
        <span className="rounded-sm border border-bad px-1.5 py-px text-[10px] uppercase tracking-wider text-bad">
          Refused
        </span>
        <span>{action ?? "Write refused"}</span>
        <span className="font-mono text-[11px] font-normal text-ink-soft">
          {humanize(outcome.refusedBecause)}
        </span>
      </p>
      <p className="mt-1 text-[12px] text-ink-soft">{REFUSAL_REASONS[outcome.refusedBecause]}</p>
      {outcome.detail !== undefined && (
        <p className="mt-1 text-[11px] text-ink-soft">{outcome.detail}</p>
      )}
    </div>
  );
}
