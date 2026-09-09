/**
 * Freezing a forecast.
 *
 * A forecast that can be silently repriced by a later corpus or rule edit is
 * not a decision record, it is a rumour. So at commit we serialise the exact
 * inputs and the exact rule to canonical JSON, hash both with SHA-256, and
 * store the digest alongside the result. Re-deriving the digest from the stored
 * strings must reproduce it forever; changing the corpus afterwards changes
 * neither the stored numbers nor the digest.
 *
 * `canonicalJson` is what makes that reproducible: keys are emitted in sorted
 * order and there is no whitespace variance, so two structurally equal objects
 * always serialise to the same bytes regardless of construction order.
 */
import { createHash } from "node:crypto";
import type {
  ForecastRequest,
  ForecastResult,
  ForecastSnapshot,
  ForecastSnapshotId,
  ISOInstant,
  SettlementRule,
} from "@/contracts";
import { CORPUS_VERSION, ENGINE_VERSION, isoDate } from "@/contracts";
import { HORIZON_MONTHS, isoFromDay, monthBoundaries } from "./simulate";

type Json = string | number | boolean | null | Json[] | { [k: string]: Json };

/**
 * Stable, whitespace-free JSON.
 * - object keys sorted lexicographically
 * - `undefined` properties omitted (never emitted as null: that would make an
 *   absent optional and an explicitly-null one hash identically)
 * - bigint rendered as its decimal string, so a minor-unit amount is exact
 * - non-finite numbers rejected: a NaN in a frozen input is a bug, not a value
 */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(canonicalise(value));
}

function canonicalise(value: unknown): Json | undefined {
  if (value === null) return null;
  const t = typeof value;
  if (t === "string" || t === "boolean") return value as Json;
  if (t === "bigint") return (value as bigint).toString();
  if (t === "number") {
    const n = value as number;
    if (!Number.isFinite(n)) throw new Error(`cannot canonicalise non-finite number: ${n}`);
    return n;
  }
  if (t === "undefined" || t === "function" || t === "symbol") return undefined;
  if (Array.isArray(value)) {
    return value.map((v) => canonicalise(v) ?? null);
  }
  const obj = value as Record<string, unknown>;
  const out: { [k: string]: Json } = {};
  for (const key of Object.keys(obj).sort()) {
    const v = canonicalise(obj[key]);
    if (v !== undefined) out[key] = v;
  }
  return out;
}

/** SHA-256 hex over the two canonical strings, newline separated. */
export function digest(inputCanonicalJson: string, ruleCanonicalJson: string): string {
  return createHash("sha256")
    .update(inputCanonicalJson, "utf8")
    .update("\n", "utf8")
    .update(ruleCanonicalJson, "utf8")
    .digest("hex");
}

/**
 * The part of a request that actually determines the numbers. Ids that only
 * address the record (tenant, opportunity, edition) are deliberately excluded:
 * copying an assumption set to a second opportunity must produce the same
 * digest, because it produces the same arithmetic.
 */
export function forecastInputPayload(request: ForecastRequest): Record<string, unknown> {
  return {
    stage: request.stage,
    asOf: request.asOf,
    seed: request.seed,
    draws: request.draws,
    horizonMonths: HORIZON_MONTHS,
    engineVersion: ENGINE_VERSION,
    ruleSnapshotId: request.ruleSnapshotId,
    assumptionSet: {
      name: request.assumptionSet.name,
      version: request.assumptionSet.version,
      inputs: request.assumptionSet.inputs,
    },
    costs: request.costs,
    funnel: request.funnel,
  };
}

export interface FreezeParams {
  readonly id: ForecastSnapshotId;
  readonly request: ForecastRequest;
  readonly result: ForecastResult;
  /** The exact rule the settlement port was bound to. */
  readonly rule: SettlementRule;
  readonly frozenAt: ISOInstant;
  readonly engineVersion?: string;
  readonly corpusVersion?: string;
}

export function freezeForecast(params: FreezeParams): ForecastSnapshot {
  const { request, result, rule } = params;
  const inputCanonicalJson = canonicalJson(forecastInputPayload(request));
  const ruleCanonicalJson = canonicalJson(rule);
  const bounds = monthBoundaries(request.asOf, HORIZON_MONTHS);
  const horizonEnd = isoDate(isoFromDay(bounds[HORIZON_MONTHS] ?? bounds[0] ?? 0));

  return {
    id: params.id,
    tenantId: request.tenantId,
    opportunityId: request.opportunityId,
    ...(request.editionId ? { editionId: request.editionId } : {}),
    asOf: request.asOf,
    horizonEnd,
    seed: request.seed,
    draws: request.draws,
    engineVersion: params.engineVersion ?? ENGINE_VERSION,
    corpusVersion: params.corpusVersion ?? CORPUS_VERSION,
    ruleSnapshotId: request.ruleSnapshotId,
    inputCanonicalJson,
    ruleCanonicalJson,
    sha256: digest(inputCanonicalJson, ruleCanonicalJson),
    result,
    frozenAt: params.frozenAt,
  };
}

/** Re-derive the digest from a stored snapshot. Must always match `sha256`. */
export const verifySnapshot = (snapshot: ForecastSnapshot): boolean =>
  digest(snapshot.inputCanonicalJson, snapshot.ruleCanonicalJson) === snapshot.sha256;
