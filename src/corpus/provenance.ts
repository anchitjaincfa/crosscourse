/**
 * Crosscourse corpus — provenance helpers.
 *
 * THE WHOLE CORPUS IS SIMULATED. Nothing in it was measured, scraped or
 * observed, so no record here may ever carry `kind: "observed"`. The only two
 * honest kinds for a fixture are:
 *
 *   - `declared` : an operator stated it (here: the fixture author stated it)
 *   - `default`  : nobody stated it; a house default was applied
 *
 * `sourceUrl` is deliberately never populated. Pointing a synthetic row at a
 * real URL would imply a measurement that did not happen.
 */
import type { ISODate, Provenance } from "@/contracts";
import { isoDate } from "@/contracts";

/** Every record in the corpus is as-of this date. */
export const CORPUS_AS_OF: ISODate = isoDate("2026-09-08");

/** An operator-stated value. Synthetic, but attributable to a stated position. */
export const declared = (note: string, sampleSize?: number): Provenance =>
  Object.freeze({
    kind: "declared" as const,
    sourceAsOf: CORPUS_AS_OF,
    ...(sampleSize === undefined ? {} : { sampleSize }),
    note: `Simulated corpus. ${note}`,
  });

/** A house default applied because nothing was stated. */
export const defaulted = (note: string): Provenance =>
  Object.freeze({
    kind: "default" as const,
    sourceAsOf: CORPUS_AS_OF,
    note: `Simulated corpus. ${note}`,
  });

/** A dated variant, for records whose stated position is older than the corpus. */
export const declaredAsOf = (asOf: string, note: string, sampleSize?: number): Provenance =>
  Object.freeze({
    kind: "declared" as const,
    sourceAsOf: isoDate(asOf),
    ...(sampleSize === undefined ? {} : { sampleSize }),
    note: `Simulated corpus. ${note}`,
  });
