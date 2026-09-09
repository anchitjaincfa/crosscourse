/**
 * The ONE display-formatting module for Crosscourse surfaces.
 *
 * Decision supported: two surfaces must never format the same number two ways.
 * A statement that says "$1,204.50" and a dashboard that says "1204.5" for the
 * same figure destroys trust in both, so every formatter lives here and every
 * component imports from here.
 *
 * Money rules (from docs/AGENT-CONTRACT.md):
 *  - Money is a minor-unit decimal string. Display goes through `formatMoney`
 *    from `@/contracts`; this module never re-implements the arithmetic.
 *  - `minorToNumber` exists for ONE purpose: projecting a value onto SVG pixel
 *    coordinates. It is never used for a displayed figure, a comparison that
 *    decides money, or anything persisted.
 */
import {
  formatMoney,
  ppmToPercent,
  toMinor,
  type EvidenceGrade,
  type ISODate,
  type ISOInstant,
  type Money,
  type Ppm,
} from "@/contracts";

/* ------------------------------------------------------------------ money */

/** Canonical money display. Everything visible goes through here. */
export function money(m: Money, opts: { readonly compact?: boolean } = {}): string {
  return formatMoney(m, opts);
}

/** Money with an explicit leading sign, for deltas and variances. */
export function moneySigned(m: Money, opts: { readonly compact?: boolean } = {}): string {
  const v = toMinor(m);
  if (v > 0n) return `+${formatMoney(m, opts)}`;
  return formatMoney(m, opts);
}

/** -1 | 0 | 1 — the sign of a money value, without touching a float. */
export function moneySign(m: Money): -1 | 0 | 1 {
  const v = toMinor(m);
  return v > 0n ? 1 : v < 0n ? -1 : 0;
}

/**
 * GEOMETRY ONLY. Converts minor units to a JS number so a value can be mapped
 * to an SVG coordinate. Never call this on a path that decides or displays money.
 */
export function minorToNumber(m: Money): number {
  const n = Number(toMinor(m));
  return Number.isFinite(n) ? n : 0;
}

/* ------------------------------------------------------------------ rates */

/** Integer ppm -> percent string. 123_400 ppm -> "12.3%". */
export function percentFromPpm(p: Ppm, digits = 1): string {
  const pct = ppmToPercent(p);
  if (!Number.isFinite(pct)) return "—";
  return `${pct.toFixed(digits)}%`;
}

/** A probability held in ppm, rendered for a risk figure. Always one decimal. */
export function probabilityFromPpm(p: Ppm): string {
  return percentFromPpm(p, 1);
}

/** A plain 0..1 fraction as a percent. Used for declared probabilities. */
export function percentFromFraction(f: number, digits = 1): string {
  if (!Number.isFinite(f)) return "—";
  return `${(f * 100).toFixed(digits)}%`;
}

/* ----------------------------------------------------------------- counts */

const GROUP_RE = /\B(?=(\d{3})+(?!\d))/g;

/** Grouped integer. Non-finite input renders as an em dash, never "NaN". */
export function integer(n: number): string {
  if (!Number.isFinite(n)) return "—";
  const r = Math.round(n);
  const neg = r < 0;
  return `${neg ? "-" : ""}${Math.abs(r).toString().replace(GROUP_RE, ",")}`;
}

/** Compact count for dense cells: 1.2k, 3.4M. */
export function count(n: number): string {
  if (!Number.isFinite(n)) return "—";
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(1)}k`;
  return integer(n);
}

/** Decimal with a fixed number of places, em dash for non-finite. */
export function decimal(n: number, digits = 2): string {
  if (!Number.isFinite(n)) return "—";
  return n.toFixed(digits);
}

/** Studio / QA hours. */
export function hours(n: number): string {
  if (!Number.isFinite(n)) return "—";
  return `${decimal(n, n % 1 === 0 ? 0 : 1)} h`;
}

/** A whole number of months, as used by payback and shelf-life copy. */
export function months(n: number): string {
  if (!Number.isFinite(n)) return "—";
  const r = Math.round(n);
  return `${r} ${Math.abs(r) === 1 ? "month" : "months"}`;
}

/* ------------------------------------------------------------------ dates */

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
] as const;

/** `2026-09-08` -> `8 Sep 2026`. Deliberately not Intl: output must be stable. */
export function date(d: ISODate | string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
  if (!m) return "—";
  const [, y, mo, dd] = m;
  const monthIndex = Number(mo) - 1;
  const name = MONTHS[monthIndex];
  if (name === undefined) return "—";
  return `${Number(dd)} ${name} ${y}`;
}

/** `2026-09-08T11:02:00.000Z` -> `8 Sep 2026 11:02 UTC`. */
export function instant(t: ISOInstant | string): string {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(t);
  if (!m) return "—";
  const [, day, hh, mm] = m;
  return `${date(day ?? "")} ${hh}:${mm} UTC`;
}

/** A rights term or reporting period. */
export function dateRange(from: ISODate | string, to: ISODate | string): string {
  return `${date(from)} → ${date(to)}`;
}

/** `2026-09` style month key from an ISODate, for monthly projections. */
export function monthLabel(d: ISODate | string): string {
  const m = /^(\d{4})-(\d{2})/.exec(d);
  if (!m) return "—";
  const [, y, mo] = m;
  const name = MONTHS[Number(mo) - 1];
  if (name === undefined) return "—";
  return `${name} ${(y ?? "").slice(2)}`;
}

/* ------------------------------------------------------------------ words */

/** Turns a contract enum member into prose when no label map exists. */
export function humanize(token: string): string {
  const spaced = token.replace(/[_-]+/g, " ").trim();
  if (spaced.length === 0) return "—";
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/** Single-line clamp for dense cells. Adds a true ellipsis, never "...". */
export function truncate(s: string, max: number): string {
  if (max <= 0) return "";
  if (s.length <= max) return s;
  return `${s.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

/**
 * The one sentence that explains what an evidence grade DID. Grades are not
 * badges here: the grade set this input's distribution width.
 */
export function gradeEffect(grade: EvidenceGrade): string {
  const width: Record<EvidenceGrade, string> = {
    A: "narrowest",
    B: "narrow",
    C: "wide",
    D: "widest",
  };
  return `Grade ${grade}: this input's own evidence set the ${width[grade]} distribution for it. It is not an overall score for the opportunity.`;
}
