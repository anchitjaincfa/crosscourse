/**
 * Small display primitives shared by every surface.
 *
 * Decision supported: reading a dense screen at a glance. Meaning is never
 * encoded by colour alone — every tone is paired with a word or a shape, so a
 * colour-blind operator and a greyscale print read the same thing.
 */
import type { ReactNode } from "react";

export type Tone = "neutral" | "accent" | "good" | "warn" | "bad";

const TONE_TEXT: Record<Tone, string> = {
  neutral: "text-ink-soft",
  accent: "text-accent",
  good: "text-good",
  warn: "text-warn",
  bad: "text-bad",
};

const TONE_BORDER: Record<Tone, string> = {
  neutral: "border-line",
  accent: "border-accent",
  good: "border-good",
  warn: "border-warn",
  bad: "border-bad",
};

/** Small rectangular label for an enum value: a status, a tier, a channel. */
export function Badge({
  children,
  tone = "neutral",
  title,
}: {
  readonly children: ReactNode;
  readonly tone?: Tone;
  readonly title?: string;
}) {
  return (
    <span
      title={title}
      className={`inline-flex items-center rounded-sm border px-1.5 py-px text-[10px] font-semibold uppercase tracking-wider ${TONE_BORDER[tone]} ${TONE_TEXT[tone]}`}
    >
      {children}
    </span>
  );
}

/** Rounded label for a value an operator selected or filtered by. */
export function Pill({
  children,
  tone = "neutral",
  title,
}: {
  readonly children: ReactNode;
  readonly tone?: Tone;
  readonly title?: string;
}) {
  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] ${TONE_BORDER[tone]} ${TONE_TEXT[tone]}`}
    >
      {children}
    </span>
  );
}

const DOT_SHAPE: Record<Tone, ReactNode> = {
  neutral: <circle cx="5" cy="5" r="3.2" fill="none" stroke="currentColor" strokeWidth="1.4" />,
  accent: <circle cx="5" cy="5" r="3.6" fill="currentColor" />,
  good: <circle cx="5" cy="5" r="3.6" fill="currentColor" />,
  warn: <path d="M5 1.2 L9 8.4 H1 Z" fill="currentColor" />,
  bad: <rect x="1.6" y="1.6" width="6.8" height="6.8" rx="1" fill="currentColor" />,
};

/**
 * A status marker. The shape differs per tone as well as the colour, and the
 * label is always rendered, because a coloured dot alone is not information.
 */
export function StatusDot({
  tone = "neutral",
  label,
  hideLabel = false,
}: {
  readonly tone?: Tone;
  readonly label: string;
  readonly hideLabel?: boolean;
}) {
  return (
    <span className={`inline-flex items-center gap-1.5 text-[12px] ${TONE_TEXT[tone]}`}>
      <svg viewBox="0 0 10 10" width="10" height="10" role="img" aria-hidden="true" className="shrink-0">
        {DOT_SHAPE[tone]}
      </svg>
      <span className={hideLabel ? "sr-only" : ""}>{label}</span>
    </span>
  );
}

export interface KeyValueRow {
  readonly label: string;
  readonly value: ReactNode;
  readonly note?: ReactNode;
}

/** Definition list for record detail. Labels left, values right-hand aligned. */
export function KeyValue({
  rows,
  columns = 1,
}: {
  readonly rows: readonly KeyValueRow[];
  readonly columns?: 1 | 2;
}) {
  return (
    <dl
      className={
        columns === 2
          ? "grid grid-cols-1 gap-x-6 gap-y-0 sm:grid-cols-2"
          : "grid grid-cols-1 gap-y-0"
      }
    >
      {rows.map((row, i) => (
        <div
          key={`${row.label}-${i}`}
          className="flex items-baseline justify-between gap-4 border-b border-line py-1.5 last:border-b-0"
        >
          <dt className="shrink-0 text-[12px] text-ink-soft">{row.label}</dt>
          <dd className="min-w-0 text-right text-[12px] tabular-nums">
            {row.value}
            {row.note !== undefined && (
              <span className="block text-[11px] font-normal text-ink-soft">{row.note}</span>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export interface MetricProps {
  readonly label: string;
  readonly value: ReactNode;
  readonly sublabel?: ReactNode;
  readonly delta?: { readonly text: string; readonly tone?: Tone };
  readonly tone?: Tone;
  readonly title?: string;
}

/** One number, named, with the caveat attached rather than in a footnote. */
export function Metric({ label, value, sublabel, delta, tone = "neutral", title }: MetricProps) {
  return (
    <div className="min-w-0" title={title}>
      <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-soft">{label}</p>
      <p className={`mt-1 text-[19px] font-semibold tabular-nums tracking-tight ${tone === "neutral" ? "text-ink" : TONE_TEXT[tone]}`}>
        {value}
      </p>
      {delta !== undefined && (
        <p className={`mt-0.5 text-[12px] tabular-nums ${TONE_TEXT[delta.tone ?? "neutral"]}`}>{delta.text}</p>
      )}
      {sublabel !== undefined && <p className="mt-0.5 text-[11px] leading-4 text-ink-soft">{sublabel}</p>}
    </div>
  );
}

/**
 * A row of metrics with hairline separators. Deliberately equal-width: side by
 * side and equally weighted is a reporting rule in this product, not a layout
 * preference.
 */
export function MetricRow({ children }: { readonly children: ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 sm:[&>*+*]:border-l sm:[&>*+*]:border-line sm:[&>*+*]:pl-4">
      {children}
    </div>
  );
}
