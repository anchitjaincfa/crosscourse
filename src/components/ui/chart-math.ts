/**
 * Pure SVG geometry for every hand-rolled Crosscourse chart.
 *
 * There is no chart library in this build, and there will not be one. The
 * arithmetic that turns a forecast into pixels lives here, separate from the
 * components, so it can be tested directly: a degenerate series (all zeros, a
 * single point, equal min and max) must produce a drawable path, never a path
 * string containing NaN. A chart that silently renders nothing is worse than a
 * chart that renders a flat line, because the operator cannot tell the
 * difference between "no risk" and "no data".
 *
 * Inputs here are plain numbers. Callers convert money with
 * `minorToNumber` from ./format, which is documented as geometry-only; money is
 * never displayed from these numbers.
 */

export interface Padding {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

export const DEFAULT_PADDING: Padding = { top: 10, right: 12, bottom: 18, left: 12 };

/** Coordinate guard. Anything non-finite becomes 0, so no path can carry NaN. */
export function coord(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

const finite = (n: number, fallback = 0): number => (Number.isFinite(n) ? n : fallback);

/**
 * Linear scale. A zero-width domain maps everything to the middle of the range
 * rather than dividing by zero.
 */
export function makeScale(
  domainMin: number,
  domainMax: number,
  rangeMin: number,
  rangeMax: number,
): (v: number) => number {
  const d0 = finite(domainMin);
  const d1 = finite(domainMax);
  const r0 = finite(rangeMin);
  const r1 = finite(rangeMax);
  const span = d1 - d0;
  if (span === 0) {
    const mid = (r0 + r1) / 2;
    return () => coord(mid);
  }
  return (v: number) => coord(r0 + ((finite(v) - d0) / span) * (r1 - r0));
}

/**
 * Domain over a value set. `includeZero` is on by default because every money
 * chart in this product needs a visible zero line: a P10 below zero is the
 * whole point of showing an interval.
 */
export function domainOf(
  values: readonly number[],
  opts: { readonly includeZero?: boolean; readonly padFraction?: number } = {},
): readonly [number, number] {
  const includeZero = opts.includeZero ?? true;
  const padFraction = opts.padFraction ?? 0.06;
  const clean = values.filter((v) => Number.isFinite(v));
  let min = includeZero ? 0 : Number.POSITIVE_INFINITY;
  let max = includeZero ? 0 : Number.NEGATIVE_INFINITY;
  for (const v of clean) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1];
  if (min === max) {
    const bump = Math.abs(min) > 0 ? Math.abs(min) * 0.5 : 1;
    return [min - bump, max + bump];
  }
  const pad = (max - min) * padFraction;
  return [min - pad, max + pad];
}

/* -------------------------------------------------------------- IntervalBar */

export interface IntervalBarInput {
  readonly p10: number;
  readonly p50: number;
  readonly p90: number;
  readonly width: number;
  readonly height: number;
  readonly padding?: Padding;
}

export interface IntervalBarGeometry {
  readonly domainMin: number;
  readonly domainMax: number;
  readonly x10: number;
  readonly x50: number;
  readonly x90: number;
  readonly zeroX: number;
  readonly barX: number;
  readonly barWidth: number;
  readonly barY: number;
  readonly barHeight: number;
  readonly axisY: number;
  /** True when the interval straddles zero — i.e. a loss is inside the range. */
  readonly straddlesZero: boolean;
}

/**
 * P10–P50–P90 bar. A wide interval must LOOK wide, so the bar is drawn on a
 * shared zero-anchored domain rather than being normalised to its own extent.
 */
export function intervalBarGeometry(input: IntervalBarInput): IntervalBarGeometry {
  const pad = input.padding ?? DEFAULT_PADDING;
  const width = Math.max(finite(input.width, 320), 1);
  const height = Math.max(finite(input.height, 44), 1);
  const left = pad.left;
  const right = Math.max(width - pad.right, left + 1);

  const a = finite(input.p10);
  const b = finite(input.p50);
  const c = finite(input.p90);
  const lo = Math.min(a, b, c);
  const hi = Math.max(a, b, c);
  const mid = Math.min(Math.max(b, lo), hi);

  const [domainMin, domainMax] = domainOf([lo, hi], { includeZero: true });
  const scale = makeScale(domainMin, domainMax, left, right);

  const x10 = scale(lo);
  const x50 = scale(mid);
  const x90 = scale(hi);
  const barHeight = Math.max(Math.min(height * 0.34, 14), 4);
  const barY = coord((height - pad.bottom) / 2 - barHeight / 2);

  return {
    domainMin,
    domainMax,
    x10,
    x50,
    x90,
    zeroX: scale(0),
    barX: Math.min(x10, x90),
    barWidth: Math.max(Math.abs(x90 - x10), 2),
    barY,
    barHeight: coord(barHeight),
    axisY: coord(height - pad.bottom + 2),
    straddlesZero: lo < 0 && hi > 0,
  };
}

/* ------------------------------------------------------------------ Tornado */

export interface TornadoInputBar {
  readonly id: string;
  readonly label: string;
  /** Contribution when this single input is held at its low value. */
  readonly low: number;
  /** Contribution when this single input is held at its high value. */
  readonly high: number;
}

export interface TornadoRow extends TornadoInputBar {
  readonly swing: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** Which side of the centre line the low end falls on. */
  readonly lowSide: "left" | "right";
}

export interface TornadoGeometry {
  readonly rows: readonly TornadoRow[];
  readonly centreX: number;
  readonly chartHeight: number;
  readonly domainMin: number;
  readonly domainMax: number;
}

/**
 * One-at-a-time sensitivity. Bars are ordered by absolute swing so the input
 * that actually moves the answer is at the top; the centre line is the base
 * case, so a bar that never crosses it never turns the decision around.
 */
export function tornadoGeometry(
  bars: readonly TornadoInputBar[],
  opts: {
    readonly width: number;
    readonly centre?: number;
    readonly rowHeight?: number;
    readonly rowGap?: number;
    readonly padding?: Padding;
  },
): TornadoGeometry {
  const pad = opts.padding ?? DEFAULT_PADDING;
  const width = Math.max(finite(opts.width, 480), 1);
  const rowHeight = Math.max(finite(opts.rowHeight ?? 16), 4);
  const rowGap = Math.max(finite(opts.rowGap ?? 6), 0);
  const centre = finite(opts.centre ?? 0);
  const left = pad.left;
  const right = Math.max(width - pad.right, left + 1);

  const ordered = bars
    .map((bar, index) => ({
      bar,
      index,
      swing: Math.abs(finite(bar.high) - finite(bar.low)),
    }))
    .sort((x, y) => (y.swing - x.swing !== 0 ? y.swing - x.swing : x.index - y.index));

  const values: number[] = [centre];
  for (const entry of ordered) {
    values.push(finite(entry.bar.low), finite(entry.bar.high));
  }
  const [domainMin, domainMax] = domainOf(values, { includeZero: false });
  const scale = makeScale(domainMin, domainMax, left, right);

  const rows: TornadoRow[] = ordered.map((entry, i) => {
    const lo = finite(entry.bar.low);
    const hi = finite(entry.bar.high);
    const xa = scale(Math.min(lo, hi));
    const xb = scale(Math.max(lo, hi));
    return {
      ...entry.bar,
      // Sanitised, not the raw input: a row must never hand a caller a value
      // that would put NaN into a label or a path.
      low: lo,
      high: hi,
      swing: entry.swing,
      x: xa,
      y: coord(pad.top + i * (rowHeight + rowGap)),
      width: Math.max(xb - xa, 2),
      height: coord(rowHeight),
      lowSide: lo <= centre ? "left" : "right",
    };
  });

  const chartHeight = coord(
    pad.top + pad.bottom + Math.max(rows.length, 1) * rowHeight + Math.max(rows.length - 1, 0) * rowGap,
  );

  return { rows, centreX: scale(centre), chartHeight, domainMin, domainMax };
}

/* ----------------------------------------------------------- WaterfallBars */

export type WaterfallStepKind = "total" | "deduction" | "residual";

export interface WaterfallStep {
  readonly key: string;
  readonly label: string;
  /** Always a positive magnitude; `kind` says whether it adds or subtracts. */
  readonly amount: number;
  readonly kind: WaterfallStepKind;
}

export interface WaterfallBar extends WaterfallStep {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly runningBefore: number;
  readonly runningAfter: number;
}

export interface WaterfallGeometry {
  readonly bars: readonly WaterfallBar[];
  readonly baselineY: number;
  readonly domainMin: number;
  readonly domainMax: number;
  readonly residual: number;
}

/**
 * The settlement waterfall, in the ONE order that is correct:
 * gross -> platform fees -> affiliate on the net -> co-producers on the
 * post-affiliate remainder -> producer residual. An earlier draft of this
 * product applied the affiliate rate to the gross; drawing the order of
 * operations on screen is how that stays visible.
 */
export function waterfallGeometry(
  steps: readonly WaterfallStep[],
  opts: {
    readonly width: number;
    readonly height: number;
    readonly padding?: Padding;
    readonly barGap?: number;
  },
): WaterfallGeometry {
  const pad = opts.padding ?? DEFAULT_PADDING;
  const width = Math.max(finite(opts.width, 520), 1);
  const height = Math.max(finite(opts.height, 180), 1);
  const gap = Math.max(finite(opts.barGap ?? 10), 0);
  const top = pad.top;
  const bottom = Math.max(height - pad.bottom, top + 1);
  const left = pad.left;
  const right = Math.max(width - pad.right, left + 1);

  let running = 0;
  const spans = steps.map((step) => {
    const amount = Math.abs(finite(step.amount));
    const before = running;
    let lo: number;
    let hi: number;
    if (step.kind === "total") {
      running = amount;
      lo = Math.min(0, amount);
      hi = Math.max(0, amount);
    } else if (step.kind === "deduction") {
      running = before - amount;
      lo = Math.min(before, running);
      hi = Math.max(before, running);
    } else {
      lo = Math.min(0, before);
      hi = Math.max(0, before);
      running = before;
    }
    return { step, lo, hi, before, after: running };
  });

  const values: number[] = [0];
  for (const span of spans) values.push(span.lo, span.hi);
  const [domainMin, domainMax] = domainOf(values, { includeZero: true });
  const yScale = makeScale(domainMin, domainMax, bottom, top);

  const n = Math.max(spans.length, 1);
  const slot = (right - left) / n;
  const barWidth = Math.max(slot - gap, 2);

  const bars: WaterfallBar[] = spans.map((span, i) => {
    const yTop = yScale(span.hi);
    const yBottom = yScale(span.lo);
    return {
      ...span.step,
      x: coord(left + i * slot + (slot - barWidth) / 2),
      y: Math.min(yTop, yBottom),
      width: coord(barWidth),
      height: Math.max(Math.abs(yBottom - yTop), 2),
      runningBefore: span.before,
      runningAfter: span.after,
    };
  });

  const last = spans[spans.length - 1];
  return {
    bars,
    baselineY: yScale(0),
    domainMin,
    domainMax,
    residual: last === undefined ? 0 : last.after,
  };
}

/* --------------------------------------------------------------- CashCurve */

export interface CashPoint {
  readonly monthIndex: number;
  readonly cumulative: number;
}

export interface CashCurvePoint extends CashPoint {
  readonly x: number;
  readonly y: number;
}

export interface CashCurveGeometry {
  readonly path: string;
  readonly points: readonly CashCurvePoint[];
  readonly zeroY: number;
  /** Deepest cumulative cash — the peak working capital the operator must fund. */
  readonly trough: CashCurvePoint | null;
  /** First month cumulative cash reaches zero or above after going negative. */
  readonly breakEven: CashCurvePoint | null;
  readonly domainMin: number;
  readonly domainMax: number;
}

/**
 * Cumulative cash. The trough is marked because peak working capital is one of
 * the three numbers this product refuses to blend away, and break-even is
 * marked because "profitable eventually" and "fundable now" are different
 * questions.
 */
export function cashCurveGeometry(
  series: readonly CashPoint[],
  opts: { readonly width: number; readonly height: number; readonly padding?: Padding },
): CashCurveGeometry {
  const pad = opts.padding ?? DEFAULT_PADDING;
  const width = Math.max(finite(opts.width, 560), 1);
  const height = Math.max(finite(opts.height, 180), 1);
  const left = pad.left;
  const right = Math.max(width - pad.right, left + 1);
  const top = pad.top;
  const bottom = Math.max(height - pad.bottom, top + 1);

  const clean = series
    .filter((p) => Number.isFinite(p.monthIndex) && Number.isFinite(p.cumulative))
    .map((p) => ({ monthIndex: p.monthIndex, cumulative: p.cumulative }));

  if (clean.length === 0) {
    const mid = coord((top + bottom) / 2);
    return {
      path: "",
      points: [],
      zeroY: mid,
      trough: null,
      breakEven: null,
      domainMin: 0,
      domainMax: 1,
    };
  }

  const indices = clean.map((p) => p.monthIndex);
  const xMin = Math.min(...indices);
  const xMax = Math.max(...indices);
  const xScale = xMin === xMax ? () => coord((left + right) / 2) : makeScale(xMin, xMax, left, right);

  const [domainMin, domainMax] = domainOf(clean.map((p) => p.cumulative), { includeZero: true });
  const yScale = makeScale(domainMin, domainMax, bottom, top);

  const points: CashCurvePoint[] = clean.map((p) => ({
    ...p,
    x: xScale(p.monthIndex),
    y: yScale(p.cumulative),
  }));

  const first = points[0];
  let path = "";
  if (first !== undefined) {
    path = `M ${first.x} ${first.y}`;
    for (let i = 1; i < points.length; i += 1) {
      const p = points[i];
      if (p !== undefined) path += ` L ${p.x} ${p.y}`;
    }
  }

  let trough: CashCurvePoint | null = null;
  for (const p of points) {
    if (trough === null || p.cumulative < trough.cumulative) trough = p;
  }

  let breakEven: CashCurvePoint | null = null;
  let wentNegative = false;
  for (const p of points) {
    if (p.cumulative < 0) {
      wentNegative = true;
      continue;
    }
    if (wentNegative && p.cumulative >= 0) {
      breakEven = p;
      break;
    }
  }

  return { path, points, zeroY: yScale(0), trough, breakEven, domainMin, domainMax };
}

/** Rounded-rectangle path used by the bar charts; safe for zero-size inputs. */
export function barPath(x: number, y: number, w: number, h: number, r = 2): string {
  const px = coord(x);
  const py = coord(y);
  const pw = Math.max(coord(w), 0);
  const ph = Math.max(coord(h), 0);
  const radius = Math.max(Math.min(coord(r), pw / 2, ph / 2), 0);
  if (pw === 0 || ph === 0) return `M ${px} ${py} L ${coord(px + pw)} ${coord(py + ph)}`;
  return [
    `M ${coord(px + radius)} ${py}`,
    `H ${coord(px + pw - radius)}`,
    radius > 0 ? `A ${radius} ${radius} 0 0 1 ${coord(px + pw)} ${coord(py + radius)}` : "",
    `V ${coord(py + ph - radius)}`,
    radius > 0 ? `A ${radius} ${radius} 0 0 1 ${coord(px + pw - radius)} ${coord(py + ph)}` : "",
    `H ${coord(px + radius)}`,
    radius > 0 ? `A ${radius} ${radius} 0 0 1 ${px} ${coord(py + ph - radius)}` : "",
    `V ${coord(py + radius)}`,
    radius > 0 ? `A ${radius} ${radius} 0 0 1 ${coord(px + radius)} ${py}` : "",
    "Z",
  ]
    .filter((s) => s !== "")
    .join(" ");
}
