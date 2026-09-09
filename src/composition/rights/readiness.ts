/**
 * Rights readiness — the pure half of the rights-provenance map.
 *
 * SCOPE. Everything here reads DECLARATIONS. Nothing in this module adjudicates
 * chain of title, verifies a licence, or decides whether anyone may publish. It
 * answers one narrower question: given what the operator has declared, which of
 * the rights this production tier actually requires are on file as granted, in
 * territory, and in term — and which cell is missing.
 *
 * WHY THE ENGINE STILL DECIDES. The blocking verdict comes from `rightsGate`
 * and `clearanceGate` in `src/engine/gates`, not from this file. This module
 * only resolves the per-cell detail the gate does not return, and
 * `readiness.test.ts` asserts the two agree on every corpus edition. A surface
 * that computed its own verdict would eventually disagree with the gate that
 * blocks the launch, and the operator would be looking at the wrong cell.
 */
import {
  RIGHT_KINDS,
  TIER_REQUIRED_RIGHTS,
  type AssetClearance,
  type ISODate,
  type ProductionTier,
  type RightKind,
  type RightsDeclaration,
  type RightsState,
  type LocaleMarket,
  type SourceAsset,
  type VoiceConsent,
} from "@/contracts";

/* ------------------------------------------------------------- territory */

/**
 * The territory an edition's rights must cover.
 *
 * The market row is authoritative (`LocaleMarket.country`); the locale suffix is
 * the fallback for a locale with no market row. The rights grant, the compliance
 * sign-off and the gate evaluation must all mean the SAME territory for the same
 * edition, so this derivation lives in one place and is pinned to the corpus's
 * own mapping by `readiness.test.ts`.
 */
export function territoryForLocale(locale: string, market: LocaleMarket | undefined): string {
  if (market !== undefined) return market.country.toUpperCase();
  const parts = locale.split("-");
  const tail = parts[parts.length - 1] ?? "";
  return tail.length === 2 ? tail.toUpperCase() : locale.toUpperCase();
}

/**
 * A declaration covers a territory when it names it, or is worldwide.
 *
 * Deliberately identical to `territoryMatches` in `src/engine/gates/evaluate`,
 * which does not export it. `readiness.test.ts` pins the two together against
 * the corpus so this copy cannot drift into a second opinion.
 */
export function territoryCovers(declared: string, wanted: string): boolean {
  const d = declared.trim().toUpperCase();
  const w = wanted.trim().toUpperCase();
  return d === w || d === "*" || d === "WW" || d === "WORLDWIDE";
}

/** ISO dates compare correctly as strings; a term is inclusive at both ends. */
export const termContains = (from: string, to: string, on: string): boolean =>
  from <= on && on <= to;

/** Whole days between two `YYYY-MM-DD` dates. Calendar arithmetic, no clock. */
export function daysBetween(from: string, to: string): number {
  const a = Date.UTC(
    Number(from.slice(0, 4)),
    Number(from.slice(5, 7)) - 1,
    Number(from.slice(8, 10)),
  );
  const b = Date.UTC(Number(to.slice(0, 4)), Number(to.slice(5, 7)) - 1, Number(to.slice(8, 10)));
  return Math.round((b - a) / 86_400_000);
}

/* ---------------------------------------------------------- term status */

/** Default window for "expiring soon". A quarter of notice on a licence renewal. */
export const EXPIRING_SOON_DAYS = 90;

export type TermStatus = "not_yet_started" | "active" | "expiring_soon" | "ended";

/**
 * The term's own status on a date, independent of the declared state.
 *
 * A GRANTED right whose term has ended is EXPIRED. That is the whole point of
 * holding the term next to the state: the state field goes stale, the calendar
 * does not.
 */
export function termStatus(
  from: string,
  to: string,
  on: string,
  soonDays: number = EXPIRING_SOON_DAYS,
): TermStatus {
  if (on < from) return "not_yet_started";
  if (on > to) return "ended";
  return daysBetween(on, to) <= soonDays ? "expiring_soon" : "active";
}

/* ------------------------------------------------------------ the matrix */

/**
 * One declaration, as a cell of right × territory × term × exclusivity.
 *
 * `effectiveState` is what the term says, not only what the state field says:
 * a `granted` declaration whose term has ended reports `expired`.
 */
export interface RightsCell {
  readonly declarationId: string;
  readonly right: RightKind;
  readonly territory: string;
  readonly termFrom: ISODate;
  readonly termTo: ISODate;
  readonly exclusive: boolean;
  readonly declaredState: RightsState;
  readonly effectiveState: RightsState;
  readonly termStatus: TermStatus;
  /** Whether this cell's territory covers the territory this edition needs. */
  readonly inTerritory: boolean;
  readonly daysToTermEnd: number;
  readonly declaration: RightsDeclaration;
}

export function toCell(
  declaration: RightsDeclaration,
  territory: string,
  on: string,
  soonDays: number = EXPIRING_SOON_DAYS,
): RightsCell {
  const status = termStatus(declaration.termFrom, declaration.termTo, on, soonDays);
  const effectiveState: RightsState =
    declaration.state === "granted" && status === "ended" ? "expired" : declaration.state;
  return {
    declarationId: declaration.id,
    right: declaration.right,
    territory: declaration.territory,
    termFrom: declaration.termFrom,
    termTo: declaration.termTo,
    exclusive: declaration.exclusive,
    declaredState: declaration.state,
    effectiveState,
    termStatus: status,
    inTerritory: territoryCovers(declaration.territory, territory),
    daysToTermEnd: daysBetween(on, declaration.termTo),
    declaration,
  };
}

/**
 * One row of the licence-scope matrix: everything declared for one right,
 * plus the single resolved answer for the territory this edition needs.
 *
 * Precedence mirrors `evaluateRight` in the gates engine exactly: a granted,
 * in-term, in-territory declaration wins outright; otherwise an explicit
 * refusal is reported ahead of an expiry, an expiry ahead of a request, and a
 * request ahead of silence. Each is a strictly more informative failure than
 * the next.
 */
export interface RightsRow {
  readonly right: RightKind;
  /** Whether this edition's production tier actually requires this right. */
  readonly required: boolean;
  readonly cells: readonly RightsCell[];
  /** The cell that decided `resolvedState`, when any declaration exists. */
  readonly decidingCell?: RightsCell;
  readonly resolvedState: RightsState;
  /** Required and not resolved to `granted`. This cell is why the gate blocks. */
  readonly blocking: boolean;
}

const STATE_PRECEDENCE: readonly RightsState[] = ["refused", "expired", "requested", "not_requested"];

export function resolveRight(
  right: RightKind,
  required: boolean,
  declarations: readonly RightsDeclaration[],
  territory: string,
  on: string,
  soonDays: number = EXPIRING_SOON_DAYS,
): RightsRow {
  const cells = declarations
    .filter((d) => d.right === right)
    .map((d) => toCell(d, territory, on, soonDays));
  const relevant = cells.filter((c) => c.inTerritory);

  const granted = relevant.filter(
    (c) => c.effectiveState === "granted" && termContains(c.termFrom, c.termTo, on),
  );
  if (granted.length > 0) {
    return {
      right,
      required,
      cells,
      decidingCell: granted[0],
      resolvedState: "granted",
      blocking: false,
    };
  }

  for (const state of STATE_PRECEDENCE) {
    const hit = relevant.find((c) => c.effectiveState === state);
    if (hit !== undefined) {
      return { right, required, cells, decidingCell: hit, resolvedState: state, blocking: required };
    }
  }

  // Nothing declared for this right in this territory at all.
  return { right, required, cells, resolvedState: "not_requested", blocking: required };
}

/** The full matrix: every required right first, then anything else declared. */
export function buildRightsMatrix(input: {
  readonly tier: ProductionTier;
  readonly territory: string;
  readonly on: string;
  readonly declarations: readonly RightsDeclaration[];
  readonly soonDays?: number;
}): readonly RightsRow[] {
  const required = new Set<RightKind>(TIER_REQUIRED_RIGHTS[input.tier]);
  const declaredKinds = new Set(input.declarations.map((d) => d.right));
  const kinds = RIGHT_KINDS.filter((k) => required.has(k) || declaredKinds.has(k));
  const rows = kinds.map((k) =>
    resolveRight(k, required.has(k), input.declarations, input.territory, input.on, input.soonDays),
  );
  // Required rights first, blocked ones at the top of that group.
  return [...rows].sort((a, b) => {
    if (a.required !== b.required) return a.required ? -1 : 1;
    if (a.blocking !== b.blocking) return a.blocking ? -1 : 1;
    return RIGHT_KINDS.indexOf(a.right) - RIGHT_KINDS.indexOf(b.right);
  });
}

/** Every cell whose term ends inside the window, granted or not. */
export function expiringCells(
  rows: readonly RightsRow[],
  soonDays: number = EXPIRING_SOON_DAYS,
): readonly RightsCell[] {
  const out: RightsCell[] = [];
  for (const row of rows) {
    for (const cell of row.cells) {
      if (cell.termStatus === "expiring_soon" && cell.daysToTermEnd <= soonDays) out.push(cell);
    }
  }
  return out.sort((a, b) => a.daysToTermEnd - b.daysToTermEnd);
}

/** Every cell whose term has already ended. Granted-but-ended is EXPIRED. */
export const expiredCells = (rows: readonly RightsRow[]): readonly RightsCell[] =>
  rows.flatMap((row) => row.cells.filter((c) => c.effectiveState === "expired"));

/* --------------------------------------------------------- asset clearance */

/**
 * `missing` and "no row at all" are the same fact: NO DECISION HAS BEEN TAKEN.
 * `replace` with no written plan is UNRESOLVED, not cleared — an operator who
 * reads "replace" as "handled" is exactly the reader this row exists to stop.
 */
export type ClearanceState = "cleared" | "planned_replacement" | "unresolved" | "undecided";

export interface ClearanceRow {
  readonly asset: SourceAsset;
  readonly clearance?: AssetClearance;
  readonly state: ClearanceState;
  /** `no` or `unknown` sublicensability — the assets that actually need work. */
  readonly attentionWorthy: boolean;
  readonly blocking: boolean;
}

export function resolveClearances(
  assets: readonly SourceAsset[],
  clearances: readonly AssetClearance[],
): readonly ClearanceRow[] {
  const byAsset = new Map(clearances.map((c) => [c.sourceAssetId, c]));
  const rows = assets.map((asset): ClearanceRow => {
    const clearance = byAsset.get(asset.id);
    const attentionWorthy = asset.sublicensable !== "yes";
    if (clearance === undefined || clearance.status === "missing") {
      return { asset, clearance, state: "undecided", attentionWorthy, blocking: true };
    }
    if (clearance.status === "replace") {
      const planned = (clearance.replacementPlan ?? "").trim() !== "";
      return {
        asset,
        clearance,
        state: planned ? "planned_replacement" : "unresolved",
        attentionWorthy,
        blocking: !planned,
      };
    }
    return { asset, clearance, state: "cleared", attentionWorthy, blocking: false };
  });
  return [...rows].sort((a, b) => {
    if (a.blocking !== b.blocking) return a.blocking ? -1 : 1;
    if (a.attentionWorthy !== b.attentionWorthy) return a.attentionWorthy ? -1 : 1;
    return a.asset.id.localeCompare(b.asset.id);
  });
}

/* ----------------------------------------------------------- voice consent */

/** Tiers whose required-rights list includes `synthetic_voice`. */
export const tierNeedsSyntheticVoice = (tier: ProductionTier): boolean =>
  TIER_REQUIRED_RIGHTS[tier].includes("synthetic_voice");

export interface VoiceConsentRow {
  readonly required: boolean;
  readonly consent?: VoiceConsent;
  readonly state: VoiceConsent["state"] | "absent";
  readonly blocking: boolean;
}

export function resolveVoiceConsent(
  tier: ProductionTier,
  consent: VoiceConsent | null | undefined,
): VoiceConsentRow {
  const required = tierNeedsSyntheticVoice(tier);
  const state = consent?.state ?? "absent";
  return {
    required,
    ...(consent ? { consent } : {}),
    state,
    blocking: required && state !== "granted",
  };
}

/* --------------------------------------------------------------- rollup */

/**
 * `not_assessed` is not a third kind of failure — it is the honest answer for
 * an opportunity that is not committed. Rights are not secured at prospect
 * stage by definition, so calling a prospect "blocked" would make the rights
 * map useless exactly where it is most useful.
 */
export type ReadinessState = "ready" | "blocked" | "not_assessed";

export interface RightsReadiness {
  readonly state: ReadinessState;
  readonly requiredCount: number;
  readonly grantedCount: number;
  readonly blockingRights: readonly RightKind[];
  readonly blockingAssetIds: readonly string[];
  readonly voiceConsentBlocking: boolean;
  readonly expiringSoon: number;
  readonly expired: number;
}

export function rollUpReadiness(input: {
  /** `false` for a prospect: gates are commit-only, so nothing is assessed. */
  readonly assessed: boolean;
  readonly rows: readonly RightsRow[];
  readonly clearances: readonly ClearanceRow[];
  readonly voice: VoiceConsentRow;
  readonly soonDays?: number;
}): RightsReadiness {
  const required = input.rows.filter((r) => r.required);
  const blockingRights = required.filter((r) => r.blocking).map((r) => r.right);
  const blockingAssetIds = input.clearances.filter((c) => c.blocking).map((c) => c.asset.id);
  const blocked =
    blockingRights.length > 0 || blockingAssetIds.length > 0 || input.voice.blocking;
  return {
    state: !input.assessed ? "not_assessed" : blocked ? "blocked" : "ready",
    requiredCount: required.length,
    grantedCount: required.filter((r) => r.resolvedState === "granted").length,
    blockingRights,
    blockingAssetIds,
    voiceConsentBlocking: input.voice.blocking,
    expiringSoon: expiringCells(input.rows, input.soonDays).length,
    expired: expiredCells(input.rows).length,
  };
}

/* ---------------------------------------------------------- source drift */

/**
 * The localized edition was cut from one source version; the course has since
 * moved. NO CONNECTOR IS CLAIMED anywhere in this product: `Course.sourceVersion`
 * is a version an operator recorded by hand, and so is the edition's. This
 * compares two manual records; it does not watch a platform.
 */
export interface SourceDrift {
  readonly editionSourceVersion: string;
  readonly courseSourceVersion: string;
  readonly drifted: boolean;
}

export const sourceDrift = (
  editionSourceVersion: string,
  courseSourceVersion: string,
): SourceDrift => ({
  editionSourceVersion,
  courseSourceVersion,
  drifted: editionSourceVersion !== courseSourceVersion,
});

/** Rendered wherever the drift queue appears. There is no integration behind it. */
export const DRIFT_MANUAL_RECORD_NOTE =
  "Both version strings are recorded by hand. Crosscourse is not connected to any " +
  "course platform and does not watch a source course for changes: this queue " +
  "compares two operator-entered records and nothing else.";
