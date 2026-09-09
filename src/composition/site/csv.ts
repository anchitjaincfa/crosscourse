/**
 * Hand-rolled RFC 4180 CSV writing. No dependency, no library, no surprises.
 *
 * Three things this module exists to get right, all of which a naive
 * `rows.map(r => r.join(","))` gets wrong:
 *
 *  1. QUOTING. A field containing a comma, a double quote, CR, LF, or leading /
 *     trailing whitespace is wrapped in double quotes and its own quotes are
 *     doubled. Anything less silently reshapes the file.
 *  2. FORMULA INJECTION. A spreadsheet treats a field beginning `=`, `+`, `@`,
 *     TAB or CR as a formula, so an exported note reading `=HYPERLINK(...)`
 *     becomes executable content in the recipient's spreadsheet. Those fields
 *     are prefixed with an apostrophe and quoted, so they open as text.
 *  3. MONEY. Money is never written as a float. Every money column in this
 *     product exports as a minor-unit integer string plus a separate currency
 *     column, which is exactly how `@/contracts` holds it.
 *
 * The leading-minus case is the one place where the injection guard and honest
 * money conflict: `-2138` is a legitimate negative minor-unit amount, not a
 * formula. So `-` is neutralised only when the field is NOT a plain number.
 */

/** RFC 4180: fields are comma separated and records end CRLF. */
export const CSV_SEPARATOR = ",";
export const CSV_EOL = "\r\n";

/** A plain decimal number, including a negative minor-unit money string. */
const NUMERIC_RE = /^-?\d+(?:\.\d+)?$/;

/** Characters a spreadsheet reads as the start of a formula. */
const RISKY_PREFIXES: readonly string[] = ["=", "+", "@", "\t", "\r"];

/** What a CSV cell may be handed. `null` and `undefined` both write as empty. */
export type CsvValue = string | number | boolean | null | undefined;

/**
 * Prefixes a formula-looking field with an apostrophe so a spreadsheet opens it
 * as text. Returns the input unchanged when it is safe — including for negative
 * numbers, which are money, not formulas.
 */
export function neutralizeFormula(value: string): string {
  if (value.length === 0) return value;
  const first = value.charAt(0);
  if (RISKY_PREFIXES.includes(first)) return `'${value}`;
  if (first === "-" && !NUMERIC_RE.test(value)) return `'${value}`;
  return value;
}

/** True when this field must be wrapped in double quotes. */
function needsQuoting(field: string): boolean {
  if (field.length === 0) return false;
  if (/[",\r\n]/.test(field)) return true;
  return field !== field.trim();
}

/** One field, escaped and quoted exactly as far as RFC 4180 requires. */
export function escapeCsvField(raw: CsvValue): string {
  const value = raw === null || raw === undefined ? "" : String(raw);
  const guarded = neutralizeFormula(value);
  // A neutralised field is always quoted: the apostrophe is part of the data
  // now, and quoting keeps that visible rather than looking like a stray char.
  if (!needsQuoting(guarded) && guarded === value) return guarded;
  return `"${guarded.replace(/"/g, '""')}"`;
}

/** One record. Never appends the line ending — `toCsv` owns record separation. */
export function toCsvRow(fields: readonly CsvValue[]): string {
  return fields.map(escapeCsvField).join(CSV_SEPARATOR);
}

export interface CsvColumn<Row> {
  /** Column header. Snake case, stable across releases: people build scripts on these. */
  readonly header: string;
  readonly value: (row: Row) => CsvValue;
}

export interface CsvTable<Row> {
  /** Used for the download filename and the on-screen label. */
  readonly name: string;
  readonly columns: readonly CsvColumn<Row>[];
  readonly rows: readonly Row[];
}

/** Header record plus one record per row, CRLF separated, with a trailing CRLF. */
export function toCsv<Row>(table: CsvTable<Row>): string {
  const header = toCsvRow(table.columns.map((c) => c.header));
  const body = table.rows.map((row) => toCsvRow(table.columns.map((c) => c.value(row))));
  return [header, ...body].join(CSV_EOL) + CSV_EOL;
}

/** `opportunities` + `2026-09-09` -> `crosscourse-opportunities-2026-09-09.csv`. */
export function csvFilename(name: string, asOf: string): string {
  const safe = name.replace(/[^a-z0-9-]+/gi, "-").toLowerCase();
  return `crosscourse-${safe}-${asOf}.csv`;
}
