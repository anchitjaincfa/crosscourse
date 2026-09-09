/**
 * The single implementation of a mandatory scope label.
 *
 * Round 3 named "authority theater" as a top-five risk: a demo that looks like
 * it is making legal, tax or accounting determinations. Every rights, tax,
 * pricing and simulated-history surface renders one of these. There is exactly
 * one implementation so it can be asserted in tests.
 */
import type { ReactNode } from "react";

export type ScopeKind = "simulated" | "rights" | "tax" | "pricing" | "keyword" | "forecast";

const COPY: Record<ScopeKind, { title: string; body: string }> = {
  simulated: {
    title: "Simulated data",
    body:
      "Every course, market, partner and transaction in this workspace is synthetic. " +
      "No catalogue was scraped and no platform account is connected.",
  },
  rights: {
    title: "Declarations, not legal conclusions",
    body:
      "Crosscourse records what you declare about rights and clearance. It does not adjudicate " +
      "chain of title, verify a licence, or tell you whether you may publish. Ask counsel.",
  },
  tax: {
    title: "Declared rate, not tax advice",
    body:
      "Withholding is computed from a rate you declare. Crosscourse makes no tax determination and " +
      "never transmits funds — payout states are record-keeping only.",
  },
  pricing: {
    title: "Illustrative pricing",
    body: "These plans are illustrative. Nothing here is purchasable and no availability is implied.",
  },
  keyword: {
    title: "Keyword-level scan",
    body:
      "This check matches strings. It does not understand meaning. A named native reviewer sign-off " +
      "is the actual quality gate.",
  },
  forecast: {
    title: "Forecast, not a projection of record",
    body:
      "Intervals come from declared assumptions over synthetic history. Synthetic history cannot " +
      "validate a model, so nothing here is a calibration or accuracy claim.",
  },
};

export function ScopeLabel({
  kind,
  compact = false,
  children,
}: {
  kind: ScopeKind;
  compact?: boolean;
  children?: ReactNode;
}) {
  const { title, body } = COPY[kind];
  return (
    <aside data-scope-label={kind} className={`scope-label${compact ? " scope-label--compact" : ""}`}>
      <span className="scope-label__title">{title}</span>
      {!compact && <span className="scope-label__body">{children ?? body}</span>}
    </aside>
  );
}

export const SCOPE_LABEL_KINDS = Object.keys(COPY) as ScopeKind[];
