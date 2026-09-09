/**
 * Board view model: stage ordering, next-actionable derivation, SLA breach
 * detection and the hours/cost rollups.
 *
 * The rollup assertions are the important ones. Cost is bigint minor units all
 * the way through: 13 stages at $412.50 is exactly $5,362.50, and a float sum of
 * the same figures is the classic way that becomes $5,362.499999.
 */
import { describe, expect, it } from "vitest";
import {
  PIPELINE_STAGES,
  asId,
  isoDate,
  isoInstant,
  money,
  toMinor,
  type Money,
  type PipelineStage,
  type StageKind,
  type StageStatus,
} from "@/contracts";
import {
  STUDIO_AS_OF,
  buildBoardRow,
  representativeStage,
  sortBoardRows,
  summariseBoard,
  type BoardEditionInput,
} from "./board";

const TENANT = "tnt_demo";
const EDITION = "edn_test_v1";

function stage(
  kind: StageKind,
  status: StageStatus,
  extra: Partial<PipelineStage> = {},
): PipelineStage {
  return {
    id: `stg_${kind}`,
    tenantId: TENANT,
    editionId: EDITION,
    kind,
    status,
    ownerName: "Studio Owner",
    studioHours: status === "not_started" ? 0 : 5,
    cost: status === "not_started" ? money(0) : money(41_250),
    slaDays: 3,
    ...extra,
  };
}

/** Thirteen stages, `doneCount` complete, optionally one blocked. */
function pipeline(doneCount: number, blockedAt?: StageKind): readonly PipelineStage[] {
  return PIPELINE_STAGES.map((kind, i) => {
    const status: StageStatus =
      blockedAt === kind ? "blocked" : i < doneCount ? "done" : i === doneCount ? "in_progress" : "not_started";
    return stage(kind, status, {
      ...(status === "not_started"
        ? {}
        : { startedAt: isoInstant("2026-06-01T09:00:00.000Z") }),
      ...(status === "done" ? { completedAt: isoInstant("2026-06-20T17:00:00.000Z") } : {}),
    });
  });
}

const input = (stages: readonly PipelineStage[]): BoardEditionInput => ({
  edition: {
    id: asId<"Edition">(EDITION),
    tenantId: asId<"Tenant">(TENANT),
    opportunityId: asId<"Opportunity">("opp_test"),
    tier: "ai_dub",
    channel: "hotmart_marketplace",
    sourceVersion: "2026.01",
    status: "in_production",
  },
  opportunity: {
    id: asId<"Opportunity">("opp_test"),
    tenantId: asId<"Tenant">(TENANT),
    courseId: asId<"Course">("crs_test"),
    locale: "pt-BR",
    stage: "committed",
    assumptionSetId: asId<"AssumptionSet">("asm_base"),
    title: "Test edition — Brazilian Portuguese",
    createdAt: isoInstant("2026-01-01T00:00:00.000Z"),
  },
  course: undefined,
  market: undefined,
  stages,
});

describe("stage ordering and next-actionable derivation", () => {
  it("orders stages canonically regardless of the order they arrive in", () => {
    const shuffled = [...pipeline(3)].reverse();
    const row = buildBoardRow(input(shuffled));
    expect(row.stageCount).toBe(PIPELINE_STAGES.length);
    expect(row.nextActionable?.kind).toBe(PIPELINE_STAGES[3]);
  });

  it("skips a blocked stage when choosing the next actionable one", () => {
    const stages = pipeline(2, "glossary"); // glossary is index 2
    const row = buildBoardRow(input(stages));
    expect(row.blocked.map((s) => s.kind)).toEqual(["glossary"]);
    // The blocked stage is not returned as work; the next workable one is.
    expect(row.nextActionable?.kind).not.toBe("glossary");
    expect(row.nextActionable?.kind).toBe("translation");
  });

  it("represents an edition by its blocked stage when one exists", () => {
    const stages = pipeline(6, "voice");
    expect(representativeStage(stages)?.kind).toBe("voice");
  });

  it("represents an unblocked edition by its next actionable stage", () => {
    expect(representativeStage(pipeline(4))?.kind).toBe(PIPELINE_STAGES[4]);
  });

  it("falls back to the last stage when nothing is left to work on", () => {
    const finished = PIPELINE_STAGES.map((k) => stage(k, "done"));
    expect(representativeStage(finished)?.kind).toBe("launch");
  });

  it("names the edition on the Kanban card, which otherwise shows only the stage", () => {
    const row = buildBoardRow(input(pipeline(2, "glossary")));
    expect(row.card?.note).toContain("Test edition");
    expect(row.card?.kind).toBe("glossary");
  });
});

describe("SLA breach detection", () => {
  it("breaches when a completed stage overran its SLA", () => {
    // started 2026-06-01, completed 2026-06-20 => 19 days against a 3-day SLA.
    const row = buildBoardRow(input(pipeline(1)));
    const done = row.breaches.find((b) => b.kind === PIPELINE_STAGES[0]);
    expect(done).toBeDefined();
    expect(done?.elapsedDays).toBe(19);
    expect(done?.overdueDays).toBe(16);
    expect(done?.open).toBe(false);
  });

  it("counts an open stage against the as-of instant, and marks it open", () => {
    const row = buildBoardRow(input(pipeline(1)), STUDIO_AS_OF);
    const open = row.openBreaches.find((b) => b.open);
    expect(open).toBeDefined();
    // 2026-06-01T09:00 -> 2026-09-08T00:00 is 98 whole days.
    expect(open?.elapsedDays).toBe(98);
  });

  it("never breaches a stage that has not started", () => {
    const notStarted = PIPELINE_STAGES.map((k) => stage(k, "not_started"));
    expect(buildBoardRow(input(notStarted)).breaches).toEqual([]);
  });
});

describe("studio-hour and cost rollups", () => {
  it("sums cost in bigint minor units, exactly", () => {
    const stages = PIPELINE_STAGES.map((k) => stage(k, "done"));
    const row = buildBoardRow(input(stages));
    const expected: Money = money(BigInt(PIPELINE_STAGES.length) * 41_250n);
    expect(row.cost).toEqual(expected);
    expect(toMinor(row.cost)).toBe(536_250n);
    expect(row.studioHours).toBe(PIPELINE_STAGES.length * 5);
  });

  it("excludes not-started stages, which carry no hours and no cost", () => {
    const row = buildBoardRow(input(pipeline(0)));
    // Only the single in-progress stage has been worked.
    expect(row.studioHours).toBe(5);
    expect(toMinor(row.cost)).toBe(41_250n);
  });

  it("totals the whole board without ever leaving bigint", () => {
    const a = buildBoardRow(input(pipeline(13)));
    const b = buildBoardRow(input(pipeline(2, "glossary")));
    const totals = summariseBoard([a, b]);
    expect(toMinor(totals.cost)).toBe(toMinor(a.cost) + toMinor(b.cost));
    expect(totals.studioHours).toBe(a.studioHours + b.studioHours);
    expect(totals.blockedEditions).toBe(1);
    expect(totals.committedEditions).toBe(2);
  });
});

describe("board ordering", () => {
  it("puts blocked editions first, then the longest overdue", () => {
    const blocked = buildBoardRow(input(pipeline(2, "glossary")));
    const clean = buildBoardRow(
      input(PIPELINE_STAGES.map((k) => stage(k, "not_started"))),
    );
    const order = sortBoardRows([clean, blocked], (k) => PIPELINE_STAGES.indexOf(k));
    expect(order[0]).toBe(blocked);
  });
});

describe("the as-of instant", () => {
  it("is a fixed instant, so a prerender and a test agree", () => {
    expect(STUDIO_AS_OF).toBe("2026-09-08T00:00:00.000Z");
    expect(isoDate(STUDIO_AS_OF.slice(0, 10))).toBe("2026-09-08");
  });
});
