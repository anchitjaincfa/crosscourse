import { describe, expect, it } from "vitest";
import {
  PIPELINE_STAGES,
  REFUSAL_REASONS,
  asId,
  isoInstant,
  money,
  type GateReport,
  type PipelineStage,
  type QualityCheckResult,
  type StageKind,
  type StageStatus,
} from "@/contracts";
import {
  blockedStages,
  compareStages,
  daysBetween,
  launchReadiness,
  nextActionableStage,
  orderStages,
  rollupByStage,
  slaBreaches,
  stageIndex,
  totalCost,
  totalStudioHours,
} from "./pipeline";

const stage = (
  kind: StageKind,
  status: StageStatus,
  over: Partial<PipelineStage> = {},
): PipelineStage => ({
  id: `stg_${kind}`,
  tenantId: asId<"Tenant">("tnt_demo"),
  editionId: asId<"Edition">("edn_negotiation_pt_br_v1"),
  kind,
  status,
  studioHours: 4,
  cost: money(10_000),
  slaDays: 3,
  ...over,
});

describe("stage ordering", () => {
  it("indexes stages in the contract's order", () => {
    expect(stageIndex("source_ingest")).toBe(0);
    expect(stageIndex("launch")).toBe(PIPELINE_STAGES.length - 1);
    expect(stageIndex("native_review")).toBeLessThan(stageIndex("qa_signoff"));
  });

  it("throws on an unknown stage rather than sorting it silently", () => {
    expect(() => stageIndex("not_a_stage" as StageKind)).toThrow(/unknown pipeline stage/);
  });

  it("sorts a shuffled board back into canonical order", () => {
    const shuffled = [stage("launch", "not_started"), stage("transcript", "done"), stage("source_ingest", "done")];
    expect(orderStages(shuffled).map((s) => s.kind)).toEqual([
      "source_ingest",
      "transcript",
      "launch",
    ]);
    expect(compareStages(shuffled[0] as PipelineStage, shuffled[1] as PipelineStage)).toBeGreaterThan(0);
  });
});

describe("nextActionableStage", () => {
  it("returns the earliest stage that is not done and not blocked", () => {
    const board = [
      stage("source_ingest", "done"),
      stage("transcript", "done"),
      stage("glossary", "blocked"),
      stage("translation", "not_started"),
    ];
    expect(nextActionableStage(board)?.kind).toBe("translation");
  });

  it("prefers work in progress over later untouched work", () => {
    const board = [stage("translation", "in_progress"), stage("voice", "not_started")];
    expect(nextActionableStage(board)?.kind).toBe("translation");
  });

  it("is undefined when everything is done or blocked", () => {
    expect(nextActionableStage([stage("launch", "done"), stage("voice", "blocked")])).toBeUndefined();
  });
});

describe("blocked-stage detection and rollups", () => {
  const board = [
    stage("source_ingest", "done", { studioHours: 2, cost: money(5_000) }),
    stage("translation", "blocked", { studioHours: 6, cost: money(12_500) }),
    stage("voice", "not_started", { studioHours: 3, cost: money(7_500) }),
  ];

  it("finds blocked stages in canonical order", () => {
    expect(blockedStages(board).map((s) => s.kind)).toEqual(["translation"]);
  });

  it("rolls up studio hours and cost in bigint minor units", () => {
    expect(totalStudioHours(board)).toBe(11);
    expect(totalCost(board)).toEqual(money(25_000));
    expect(totalCost([])).toEqual(money(0));
  });

  it("refuses to add money across currencies", () => {
    const mixed = [...board, stage("pricing", "not_started", { cost: money(100, "BRL") })];
    expect(() => totalCost(mixed)).toThrow(/currency mismatch/);
  });

  it("rolls up per stage kind, skipping empty stages", () => {
    const rows = rollupByStage(board);
    expect(rows.map((r) => r.kind)).toEqual(["source_ingest", "translation", "voice"]);
    expect(rows[1]?.cost).toEqual(money(12_500));
  });
});

describe("SLA breach detection", () => {
  const asOf = isoInstant("2026-10-10T00:00:00.000Z");

  it("counts whole days between instants", () => {
    expect(daysBetween("2026-10-01T00:00:00.000Z", "2026-10-04T00:00:00.000Z")).toBe(3);
  });

  it("breaches an open stage that has run past its SLA", () => {
    const board = [
      stage("translation", "in_progress", { slaDays: 3, startedAt: isoInstant("2026-10-01T00:00:00.000Z") }),
    ];
    const breaches = slaBreaches(board, asOf);
    expect(breaches).toHaveLength(1);
    expect(breaches[0]?.overdueDays).toBe(6);
    expect(breaches[0]?.open).toBe(true);
  });

  it("breaches a completed stage that took too long", () => {
    const board = [
      stage("voice", "done", {
        slaDays: 2,
        startedAt: isoInstant("2026-10-01T00:00:00.000Z"),
        completedAt: isoInstant("2026-10-05T00:00:00.000Z"),
      }),
    ];
    expect(slaBreaches(board, asOf)[0]?.open).toBe(false);
    expect(slaBreaches(board, asOf)[0]?.elapsedDays).toBe(4);
  });

  it("does not breach a stage that never started, or one inside its SLA", () => {
    const board = [
      stage("voice", "not_started", { slaDays: 1 }),
      stage("qa_signoff", "in_progress", { slaDays: 30, startedAt: isoInstant("2026-10-01T00:00:00.000Z") }),
    ];
    expect(slaBreaches(board, asOf)).toEqual([]);
  });
});

describe("launch readiness", () => {
  const passingGates: GateReport & { evaluated: boolean } = {
    editionId: "edn_negotiation_pt_br_v1",
    evaluated: true,
    allPass: true,
    blockedCount: 0,
    results: [
      {
        gate: "rights",
        status: "pass",
        reasonCode: "RIGHTS_OK",
        reason: "ok",
        evidenceIds: [],
        evaluatedAt: "2026-10-01T12:00:00.000Z",
      },
    ],
  };
  const passingQuality: QualityCheckResult[] = [
    { kind: "timing_fit", status: "pass", detail: "fits", findings: [] },
    { kind: "native_reviewer_signoff", status: "pass", detail: "signed", findings: [] },
    { kind: "forbidden_claims_keyword", status: "warn", detail: "one hit", findings: ["x"] },
  ];

  it("is ready when no gate blocks and no check fails or is pending", () => {
    const r = launchReadiness({ gates: passingGates, quality: passingQuality });
    expect(r.ready).toBe(true);
    expect(r.reasonCode).toBeUndefined();
    expect(r.blockers).toEqual([]);
  });

  it("refuses with GATE_BLOCKED while a gate is blocked", () => {
    const gates: GateReport & { evaluated: boolean } = {
      ...passingGates,
      allPass: false,
      blockedCount: 1,
      results: [
        {
          gate: "partner",
          status: "blocked",
          reasonCode: "PARTNER_NONE",
          reason: "No declared, contactable partner in this locale.",
          evidenceIds: [],
          evaluatedAt: "2026-10-01T12:00:00.000Z",
        },
      ],
    };
    const r = launchReadiness({ gates, quality: passingQuality });
    expect(r.ready).toBe(false);
    expect(r.reasonCode).toBe("GATE_BLOCKED");
    expect(r.reason).toBe(REFUSAL_REASONS.GATE_BLOCKED);
    expect(r.blockers[0]).toContain("PARTNER_NONE");
  });

  it("refuses while the native reviewer sign-off is pending", () => {
    const r = launchReadiness({
      gates: passingGates,
      quality: [{ kind: "native_reviewer_signoff", status: "pending", detail: "unsigned", findings: [] }],
    });
    expect(r.ready).toBe(false);
    expect(r.reasonCode).toBe("GATE_BLOCKED");
    expect(r.blockers[0]).toContain("native_reviewer_signoff");
  });

  it("refuses on a failing quality check", () => {
    const r = launchReadiness({
      gates: passingGates,
      quality: [{ kind: "timing_fit", status: "fail", detail: "overruns", findings: [] }],
    });
    expect(r.ready).toBe(false);
  });

  it("refuses when the gates were never evaluated", () => {
    const r = launchReadiness({
      gates: { editionId: "edn_x", evaluated: false, allPass: false, blockedCount: 0, results: [] },
      quality: [],
    });
    expect(r.ready).toBe(false);
    expect(r.blockers[0]).toContain("not been evaluated");
  });
});
