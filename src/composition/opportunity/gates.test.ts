/**
 * `evaluated` is read BEFORE `allPass`, everywhere.
 *
 * A prospect's gate report has `evaluated: false` and, necessarily,
 * `allPass: false`. A surface that reads `allPass` first renders every prospect
 * as blocked — which is the exact bug `evaluated` was added to the contract to
 * prevent, and which would destroy the screening tool. These tests fail if that
 * ordering is ever reversed.
 */
import { describe, expect, it } from "vitest";
import {
  GATE_KINDS,
  GATE_REASONS,
  isoDate,
  isoInstant,
  type GateKind,
  type GateReport,
  type GateResult,
} from "@/contracts";
import {
  ARCHIVED_NOTE,
  FORECAST_DEPENDENT_GATES,
  FORECAST_INDEPENDENT_GATES,
  NO_EDITION_NOTE,
  PARTIAL_REPORT_NOTE,
  PROSPECT_NOT_ASSESSED_NOTE,
  channelPort,
  gateSummaryText,
  gateSummaryTone,
  presentGates,
  requiredPaybackMonths,
} from "./gates";

const at = isoInstant("2026-09-08T00:00:00.000Z");

const gate = (kind: GateKind, status: "pass" | "blocked"): GateResult => ({
  gate: kind,
  status,
  reasonCode: status === "pass" ? "RIGHTS_OK" : "RIGHTS_MISSING",
  reason: status === "pass" ? GATE_REASONS.RIGHTS_OK : GATE_REASONS.RIGHTS_MISSING,
  evidenceIds: [],
  evaluatedAt: at,
});

const report = (results: readonly GateResult[], evaluated: boolean): GateReport => ({
  editionId: "edn_x",
  results,
  evaluated,
  allPass: evaluated && results.every((r) => r.status === "pass"),
  blockedCount: results.filter((r) => r.status === "blocked").length,
});

describe("presentGates", () => {
  it("renders a prospect as NOT ASSESSED even though allPass is false", () => {
    const prospectReport = report([], false);
    expect(prospectReport.allPass).toBe(false); // the trap
    const view = presentGates({
      stage: "prospect",
      hasEdition: true,
      report: prospectReport,
      partialResults: null,
    });
    expect(view.kind).toBe("not_assessed");
    expect(view.kind === "not_assessed" && view.note).toBe(PROSPECT_NOT_ASSESSED_NOTE);
  });

  it("never reports a prospect as blocked, whatever the report says", () => {
    const view = presentGates({
      stage: "prospect",
      hasEdition: true,
      report: report([gate("rights", "blocked")], false),
      partialResults: [gate("rights", "blocked")],
    });
    expect(view.kind).toBe("not_assessed");
    expect(gateSummaryText(view)).toBe("Not assessed");
    expect(gateSummaryTone(view)).toBe("neutral");
  });

  it("archived wins over every other branch", () => {
    const view = presentGates({
      stage: "archived",
      hasEdition: true,
      report: report(GATE_KINDS.map((k) => gate(k, "pass")), true),
      partialResults: null,
    });
    expect(view.kind).toBe("archived");
    expect(view.kind === "archived" && view.note).toBe(ARCHIVED_NOTE);
  });

  it("says so when a committed opportunity has no edition to gate", () => {
    const view = presentGates({
      stage: "committed",
      hasEdition: false,
      report: null,
      partialResults: null,
    });
    expect(view.kind).toBe("no_edition");
    expect(view.kind === "no_edition" && view.note).toBe(NO_EDITION_NOTE);
    expect(gateSummaryText(view)).toBe("No edition");
  });

  it("renders a full committed report as pass or blocked", () => {
    const pass = presentGates({
      stage: "committed",
      hasEdition: true,
      report: report(GATE_KINDS.map((k) => gate(k, "pass")), true),
      partialResults: null,
    });
    expect(pass.kind).toBe("full");
    expect(gateSummaryText(pass)).toBe(`All ${GATE_KINDS.length} pass`);
    expect(gateSummaryTone(pass)).toBe("good");

    const blocked = presentGates({
      stage: "committed",
      hasEdition: true,
      report: report(
        GATE_KINDS.map((k) => gate(k, k === "channel" ? "blocked" : "pass")),
        true,
      ),
      partialResults: null,
    });
    expect(blocked.kind).toBe("full");
    expect(gateSummaryText(blocked)).toBe(`1 of ${GATE_KINDS.length} blocked`);
    expect(gateSummaryTone(blocked)).toBe("bad");
  });

  it("falls back to a partial report, and a partial report is not a pass", () => {
    const view = presentGates({
      stage: "committed",
      hasEdition: true,
      report: null,
      partialResults: FORECAST_INDEPENDENT_GATES.map((k) => gate(k, "pass")),
    });
    expect(view.kind).toBe("partial");
    if (view.kind !== "partial") throw new Error("unreachable");
    expect(view.unassessed).toEqual(FORECAST_DEPENDENT_GATES);
    expect(view.note).toBe(PARTIAL_REPORT_NOTE);
    // The summary must never read as "all pass" when a gate was not assessed.
    expect(gateSummaryText(view)).toBe(
      `${FORECAST_INDEPENDENT_GATES.length} of ${GATE_KINDS.length} assessed, none blocked`,
    );
    expect(gateSummaryTone(view)).toBe("warn");
  });

  it("splits the six gates into forecast-dependent and forecast-independent", () => {
    expect([...FORECAST_INDEPENDENT_GATES, ...FORECAST_DEPENDENT_GATES].sort()).toEqual(
      [...GATE_KINDS].sort(),
    );
    expect(FORECAST_DEPENDENT_GATES).toEqual(["shelf_life"]);
  });
});

describe("requiredPaybackMonths", () => {
  it("turns a zero-based break-even month into a month count", () => {
    expect(requiredPaybackMonths(0, 12)).toEqual({ months: 1, exceedsHorizon: false });
    expect(requiredPaybackMonths(7, 12)).toEqual({ months: 8, exceedsHorizon: false });
  });

  it("flags a plan that never recovers inside the horizon", () => {
    expect(requiredPaybackMonths(undefined, 12)).toEqual({ months: 13, exceedsHorizon: true });
  });
});

describe("channel eligibility port", () => {
  const on = isoDate("2026-09-08");

  it("resolves the rule the Subscriptions Program publishes", () => {
    const rule = channelPort({ channel: "udemy_subscriptions", on });
    expect(rule?.acceptedTiers).toEqual(["localized_assets", "native_record"]);
  });

  it("returns undefined with no rule on file, so the gate fails closed", () => {
    expect(channelPort({ channel: "udemy_marketplace", on })).toBeUndefined();
  });
});
