import { describe, expect, it } from "vitest";
import {
  ENGINE_VERSION,
  CORPUS_VERSION,
  asId,
  isoDate,
  isoInstant,
  money,
  type ForecastResult,
  type ForecastSnapshot,
  type JournalEntry,
} from "@/contracts";
import { canonicalJson, digest } from "@/engine/forecast/snapshot";
import {
  compareActualsToSnapshot,
  experimentViews,
  frozenSnapshotView,
  groupVarianceByCause,
  refuseSnapshotEdit,
  type VarianceAnnotation,
} from "./forecasts";

const TENANT = asId<"Tenant">("tnt_demo");
const EDITION = asId<"Edition">("edn_negotiation_pt_br_v1");
const OPPORTUNITY = asId<"Opportunity">("opp_negotiation_pt_br");

const result: ForecastResult = {
  stage: "committed",
  draws: 10_000,
  seed: 20260908,
  contributionP10: money(-40_000),
  contributionP50: money(120_000),
  contributionP90: money(410_000),
  contributionExpected: money(150_000),
  lossProbabilityPpm: 184_000,
  peakWorkingCapitalP90: money(260_000),
  monthly: [],
  sensitivity: [],
  widestInputGrade: "C",
  inputGrades: {},
};

function snapshotFixture(): ForecastSnapshot {
  const inputCanonicalJson = canonicalJson({ seed: 20260908, draws: 10_000, stage: "committed" });
  const ruleCanonicalJson = canonicalJson({ platform: "hotmart", affiliateRatePpm: 400_000 });
  return {
    id: asId<"ForecastSnapshot">("fcs_0001"),
    tenantId: TENANT,
    opportunityId: OPPORTUNITY,
    editionId: EDITION,
    asOf: isoDate("2026-09-08"),
    horizonEnd: isoDate("2027-09-08"),
    seed: 20260908,
    draws: 10_000,
    engineVersion: ENGINE_VERSION,
    corpusVersion: CORPUS_VERSION,
    ruleSnapshotId: asId<"RuleSnapshot">("rsn_hotmart_2026_09"),
    inputCanonicalJson,
    ruleCanonicalJson,
    sha256: digest(inputCanonicalJson, ruleCanonicalJson),
    result,
    frozenAt: isoInstant("2026-09-08T10:00:00.000Z"),
  };
}

describe("frozen snapshots", () => {
  it("re-derives the digest from the stored canonical JSON", () => {
    const view = frozenSnapshotView(snapshotFixture());
    expect(view.digestVerified).toBe(true);
    expect(view.inputBytes).toBeGreaterThan(0);
  });

  it("reports a rewritten record as unverified rather than rendering it as sound", () => {
    const tampered: ForecastSnapshot = {
      ...snapshotFixture(),
      inputCanonicalJson: canonicalJson({ seed: 1, draws: 10, stage: "committed" }),
    };
    expect(frozenSnapshotView(tampered).digestVerified).toBe(false);
  });

  it("refuses an edit with FROZEN_SNAPSHOT and names the digest", () => {
    const snapshot = snapshotFixture();
    const outcome = refuseSnapshotEdit(snapshot);
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.refusedBecause).toBe("FROZEN_SNAPSHOT");
      expect(outcome.detail).toContain(snapshot.sha256);
    }
  });
});

describe("actuals against a frozen forecast", () => {
  it("derives actual contribution from posted journals, not from a re-run", () => {
    const journals: readonly JournalEntry[] = [
      {
        id: asId<"Journal">("jrn_1"),
        tenantId: TENANT,
        editionId: EDITION,
        sourceEventId: asId<"LedgerEvent">("led_1"),
        occurredAt: isoInstant("2026-10-01T12:00:00.000Z"),
        narrative: "Reported sale",
        postings: [
          { account: "receivable", amount: money(3_208) },
          { account: "revenue", amount: money(-3_208) },
        ],
      },
      {
        id: asId<"Journal">("jrn_2"),
        tenantId: TENANT,
        editionId: EDITION,
        sourceEventId: asId<"LedgerEvent">("led_2"),
        occurredAt: isoInstant("2026-10-03T12:00:00.000Z"),
        narrative: "Marketing spend",
        postings: [
          { account: "marketing_cost", amount: money(1_000) },
          { account: "cash", amount: money(-1_000) },
        ],
      },
    ];
    const cmp = compareActualsToSnapshot(snapshotFixture(), journals);
    expect(cmp.revenueToDate.minor).toBe("3208");
    expect(cmp.expensesToDate.minor).toBe("1000");
    expect(cmp.actualContributionToDate.minor).toBe("2208");
    expect(cmp.delta.minor).toBe(String(2_208 - 120_000));
    expect(cmp.postedThrough).toBe("2026-10-03T12:00:00.000Z");
  });

  it("ignores journals for another edition or another tenant", () => {
    const foreign: JournalEntry = {
      id: asId<"Journal">("jrn_x"),
      tenantId: asId<"Tenant">("tnt_other"),
      editionId: EDITION,
      sourceEventId: asId<"LedgerEvent">("led_x"),
      occurredAt: isoInstant("2026-10-01T12:00:00.000Z"),
      narrative: "Someone else's revenue",
      postings: [{ account: "revenue", amount: money(-999_999) }],
    };
    expect(compareActualsToSnapshot(snapshotFixture(), [foreign]).revenueToDate.minor).toBe("0");
  });
});

describe("variance causes", () => {
  it("groups annotations by the closed taxonomy, most common first", () => {
    const rows: readonly VarianceAnnotation[] = [
      { snapshotId: "fcs_0001", cause: "cac_above_forecast", note: "paid CAC ran hot", recordedAt: "2027-01-02" },
      { snapshotId: "fcs_0002", cause: "launch_delayed", note: "dub QA slipped", recordedAt: "2027-01-03" },
      { snapshotId: "fcs_0003", cause: "cac_above_forecast", note: "again", recordedAt: "2027-01-04" },
    ];
    const groups = groupVarianceByCause(rows);
    expect(groups.map((g) => g.cause)).toEqual(["cac_above_forecast", "launch_delayed"]);
    expect(groups[0]?.count).toBe(2);
    expect(groups[0]?.label).toBe("CAC above forecast");
    expect(groups[1]?.notes).toEqual(["dub QA slipped"]);
  });

  it("returns nothing rather than inventing a cause when there are no annotations", () => {
    expect(groupVarianceByCause([])).toEqual([]);
  });
});

describe("experiment log", () => {
  it("reports the decision and whether the deadline has passed", () => {
    const views = experimentViews(
      [
        {
          id: "exp_1",
          tenantId: TENANT,
          opportunityId: OPPORTUNITY,
          hypothesis: "A pt-BR AI dub sells at 40% of the US list price",
          deadline: isoDate("2027-01-31"),
          lossLimit: money(500_000),
          decision: "running",
        },
      ],
      isoDate("2027-02-05"),
    );
    expect(views[0]?.deadlinePassed).toBe(true);
    expect(views[0]?.open).toBe(true);
    expect(views[0]?.decisionLabel).toBe("Running");
  });
});
