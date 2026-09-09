import { describe, expect, it } from "vitest";
import {
  GATE_KINDS,
  GATE_REASONS,
  asId,
  canonical,
  isoDate,
  isoInstant,
  money,
  type AssetClearance,
  type Channel,
  type ChannelEligibilityRule,
  type ComplianceSignoff,
  type EditionId,
  type GateResult,
  type Partner,
  type ProductionTier,
  type Provenance,
  type RightKind,
  type RightsDeclaration,
  type SourceAsset,
  type TenantId,
  type VoiceConsent,
} from "@/contracts";
import {
  PROSPECT_NOT_ASSESSED_NOTE,
  type ChannelEligibilityPort,
  type GateInput,
  channelGate,
  evaluateGates,
} from "./evaluate";

/* --------------------------------------------------------------- fixtures */
/* Built inline on purpose: src/corpus is another agent's module and may not
   exist on this branch. Only @/contracts is imported. */

const TENANT = asId<"Tenant">(canonical.CANONICAL_TENANT_ID) as TenantId;
const EDITION = asId<"Edition">(canonical.CANONICAL_EDITION_ID) as EditionId;
const COURSE = asId<"Course">(canonical.CANONICAL_COURSE_ID);
const AT = isoInstant("2026-10-01T12:00:00.000Z");
const TERRITORY = "BR";
const LOCALE = "pt-BR";

const prov: Provenance = { kind: "declared", sourceAsOf: isoDate("2026-09-01") };

const right = (
  r: RightKind,
  over: Partial<RightsDeclaration> = {},
): RightsDeclaration => ({
  id: asId<"RightsDeclaration">(`rgt_${r}`),
  tenantId: TENANT,
  editionId: EDITION,
  right: r,
  territory: TERRITORY,
  termFrom: isoDate("2026-01-01"),
  termTo: isoDate("2027-12-31"),
  exclusive: false,
  state: "granted",
  provenance: prov,
  ...over,
});

const AI_DUB_RIGHTS: readonly RightsDeclaration[] = [
  right("translate"),
  right("adapt"),
  right("dub"),
  right("synthetic_voice"),
];

const VOICE_CONSENT: VoiceConsent = {
  id: asId<"VoiceConsent">("vc_1"),
  tenantId: TENANT,
  editionId: EDITION,
  subjectName: "Dana Reyes",
  state: "granted",
  scopeNote: "Synthetic voice, pt-BR edition only.",
  provenance: prov,
};

const ASSET: SourceAsset = {
  id: "ast_music_1",
  courseId: COURSE,
  kind: "music",
  description: "Intro sting",
  sublicensable: "yes",
};

const CLEARANCE: AssetClearance = {
  id: asId<"AssetClearance">("clr_1"),
  tenantId: TENANT,
  editionId: EDITION,
  sourceAssetId: ASSET.id,
  status: "cleared",
  provenance: prov,
};

const PARTNER: Partner = {
  id: asId<"Partner">("ptn_br_1"),
  tenantId: TENANT,
  name: "Escola Prisma",
  locale: LOCALE,
  roles: ["co_producer"],
  contactable: true,
  declaredAudience: 42_000,
  categoryCredibility: ["business"],
  paymentRails: ["pix"],
  evidence: [prov],
};

/** A named reviewer's sign-off, in the ONE contract type for that fact. */
const complianceSignoff = (
  id: string,
  over: Partial<ComplianceSignoff> = {},
): ComplianceSignoff => ({
  id: asId<"ComplianceSignoff">(id),
  tenantId: TENANT,
  editionId: EDITION,
  reviewerName: "Ana Lima",
  territory: TERRITORY,
  signedAt: AT,
  ...over,
});

const channelRule = (
  channel: Channel,
  acceptedTiers: readonly ProductionTier[],
): ChannelEligibilityRule => ({
  id: asId<"ChannelRule">(`chr_${channel}`),
  channel,
  effectiveFrom: isoDate("2026-01-01"),
  acceptedTiers,
  requirements: [],
  source: { url: "https://example.invalid/policy", asOf: isoDate("2026-09-01"), status: "unverified" },
});

/**
 * The injected port. Hotmart takes anything; the Udemy Subscriptions Program
 * requires fully localized materials, so a dub-only edition is ineligible.
 * Every other channel has no rule on file.
 */
const RULES: readonly ChannelEligibilityRule[] = [
  channelRule("hotmart_marketplace", ["subtitles", "ai_dub", "localized_assets", "native_record"]),
  channelRule("udemy_subscriptions", ["localized_assets", "native_record"]),
];

const port: ChannelEligibilityPort = ({ channel, on }) =>
  RULES.find(
    (r) => r.channel === channel && r.effectiveFrom <= on && (r.effectiveTo ?? "9999-12-31") >= on,
  );

const emptyPort: ChannelEligibilityPort = () => undefined;

const baseInput = (over: Partial<GateInput> = {}): GateInput => ({
  stage: "committed",
  edition: { id: EDITION, tier: "ai_dub", channel: "hotmart_marketplace" },
  course: { id: COURSE, decayClass: "medium", regulatedClaims: false },
  territory: TERRITORY,
  locale: LOCALE,
  evaluatedAt: AT,
  rights: AI_DUB_RIGHTS,
  voiceConsents: [VOICE_CONSENT],
  sourceAssets: [ASSET],
  clearances: [CLEARANCE],
  partners: [PARTNER],
  signoffs: [],
  requiredPaybackMonths: 12,
  channelPort: port,
  ...over,
});

const byGate = (results: readonly GateResult[]) =>
  Object.fromEntries(results.map((r) => [r.gate, r]));

/* ------------------------------------------------------------ happy path */

describe("the canonical edition", () => {
  it("passes all six gates, matching CANONICAL_GATE_EXPECTATIONS", () => {
    const report = evaluateGates(baseInput());
    expect(report.evaluated).toBe(true);
    expect(report.editionId).toBe(canonical.CANONICAL_EDITION_ID);
    expect(report.results).toHaveLength(GATE_KINDS.length);
    expect(report.allPass).toBe(true);
    expect(report.blockedCount).toBe(0);

    const map = byGate(report.results);
    for (const kind of GATE_KINDS) {
      expect(map[kind]?.status).toBe(canonical.CANONICAL_GATE_EXPECTATIONS[kind]);
    }
  });

  it("evaluates the gates in the order the contract lists them", () => {
    expect(evaluateGates(baseInput()).results.map((r) => r.gate)).toEqual([...GATE_KINDS]);
  });

  it("only ever emits reason codes from GATE_REASONS", () => {
    const report = evaluateGates(baseInput());
    for (const r of report.results) {
      expect(Object.keys(GATE_REASONS)).toContain(r.reasonCode);
      expect(r.reason).toBe(GATE_REASONS[r.reasonCode as keyof typeof GATE_REASONS]);
    }
  });
});

/* ------------------------------------------------------- prospects never */

describe("prospects", () => {
  it("are never blocked: the report is empty and explicitly not assessed", () => {
    for (const stage of ["prospect", "archived"] as const) {
      const report = evaluateGates(baseInput({ stage, rights: [], partners: [], clearances: [] }));
      expect(report.evaluated).toBe(false);
      expect(report.results).toEqual([]);
      expect(report.blockedCount).toBe(0);
      /* The explanation is one constant, rendered by callers when
         `evaluated` is false; it is not copied onto every report. */
      expect(PROSPECT_NOT_ASSESSED_NOTE).toMatch(/neither a pass nor a block/);
    }
  });

  it("stay unassessed even when every underlying fact would block a committed edition", () => {
    const broken = baseInput({
      stage: "prospect",
      rights: [],
      voiceConsents: [],
      clearances: [],
      partners: [],
      requiredPaybackMonths: 999,
      channelPort: emptyPort,
    });
    expect(evaluateGates(broken).results).toHaveLength(0);
  });
});

/* --------------------------------------------------------- blocked paths */

describe("blocking paths, one reason code each", () => {
  const codeFor = (over: Partial<GateInput>, gate: string) => {
    const map = byGate(evaluateGates(baseInput(over)).results);
    return map[gate];
  };

  it("RIGHTS_MISSING when a required right was never declared", () => {
    const r = codeFor({ rights: [right("translate"), right("adapt")] }, "rights");
    expect(r?.status).toBe("blocked");
    expect(r?.reasonCode).toBe("RIGHTS_MISSING");
    expect(r?.unblockingAction).toBeTruthy();
  });

  it("RIGHTS_EXPIRED when the term does not contain the evaluation date", () => {
    const r = codeFor(
      {
        rights: [
          right("translate"),
          right("adapt"),
          right("dub", { termTo: isoDate("2026-06-30") }),
          right("synthetic_voice"),
        ],
      },
      "rights",
    );
    expect(r?.reasonCode).toBe("RIGHTS_EXPIRED");
  });

  it("RIGHTS_EXPIRED when a declaration is recorded as expired", () => {
    const r = codeFor(
      {
        rights: [
          right("translate"),
          right("adapt", { state: "expired" }),
          right("dub"),
          right("synthetic_voice"),
        ],
      },
      "rights",
    );
    expect(r?.reasonCode).toBe("RIGHTS_EXPIRED");
  });

  it("RIGHTS_REFUSED when a required right was refused", () => {
    const r = codeFor(
      {
        rights: [
          right("translate", { state: "refused" }),
          right("adapt"),
          right("dub"),
          right("synthetic_voice"),
        ],
      },
      "rights",
    );
    expect(r?.reasonCode).toBe("RIGHTS_REFUSED");
  });

  it("RIGHTS_MISSING when the grant covers a different territory", () => {
    const r = codeFor({ rights: AI_DUB_RIGHTS.map((d) => ({ ...d, territory: "PT" })) }, "rights");
    expect(r?.reasonCode).toBe("RIGHTS_MISSING");
  });

  it("accepts a worldwide grant for the territory", () => {
    const r = codeFor({ rights: AI_DUB_RIGHTS.map((d) => ({ ...d, territory: "WW" })) }, "rights");
    expect(r?.status).toBe("pass");
  });

  it("RIGHTS_NO_VOICE_CONSENT when the tier needs synthetic voice and consent is absent", () => {
    const r = codeFor({ voiceConsents: [] }, "rights");
    expect(r?.reasonCode).toBe("RIGHTS_NO_VOICE_CONSENT");
  });

  it("RIGHTS_NO_VOICE_CONSENT when consent exists but is not granted", () => {
    const r = codeFor({ voiceConsents: [{ ...VOICE_CONSENT, state: "refused" }] }, "rights");
    expect(r?.reasonCode).toBe("RIGHTS_NO_VOICE_CONSENT");
  });

  it("does not require voice consent for a tier that does not use one", () => {
    const r = codeFor(
      {
        edition: { id: EDITION, tier: "subtitles", channel: "hotmart_marketplace" },
        voiceConsents: [],
      },
      "rights",
    );
    expect(r?.status).toBe("pass");
    expect(r?.reasonCode).toBe("RIGHTS_OK");
  });

  it("CLEARANCE_MISSING when an asset has no decision", () => {
    const r = codeFor({ clearances: [] }, "clearance");
    expect(r?.reasonCode).toBe("CLEARANCE_MISSING");
    expect(r?.evidenceIds).toContain(ASSET.id);
  });

  it("CLEARANCE_MISSING when the decision is itself recorded as missing", () => {
    const r = codeFor({ clearances: [{ ...CLEARANCE, status: "missing" }] }, "clearance");
    expect(r?.reasonCode).toBe("CLEARANCE_MISSING");
  });

  it("CLEARANCE_UNRESOLVED for replace with no replacement plan", () => {
    const r = codeFor({ clearances: [{ ...CLEARANCE, status: "replace" }] }, "clearance");
    expect(r?.reasonCode).toBe("CLEARANCE_UNRESOLVED");
  });

  it("passes clearance when replace carries a plan", () => {
    const r = codeFor(
      { clearances: [{ ...CLEARANCE, status: "replace", replacementPlan: "Swap for library track LB-12." }] },
      "clearance",
    );
    expect(r?.status).toBe("pass");
  });

  it("CHANNEL_TIER_REJECTED when the channel refuses the tier", () => {
    const r = codeFor(
      { edition: { id: EDITION, tier: "ai_dub", channel: "udemy_subscriptions" } },
      "channel",
    );
    expect(r?.reasonCode).toBe("CHANNEL_TIER_REJECTED");
  });

  it("CHANNEL_NO_RULE fails closed when no rule is on file", () => {
    const r = codeFor({ channelPort: emptyPort }, "channel");
    expect(r?.status).toBe("blocked");
    expect(r?.reasonCode).toBe("CHANNEL_NO_RULE");
  });

  it("COMPLIANCE_UNSIGNED when regulated claims lack a named sign-off", () => {
    const r = codeFor({ course: { id: COURSE, decayClass: "medium", regulatedClaims: true } }, "compliance");
    expect(r?.reasonCode).toBe("COMPLIANCE_UNSIGNED");
  });

  it("COMPLIANCE_UNSIGNED when the sign-off is for another territory", () => {
    const signoff = complianceSignoff("sgn_1", { reviewerName: "Ana Lima", territory: "PT" });
    const r = codeFor(
      { course: { id: COURSE, decayClass: "medium", regulatedClaims: true }, signoffs: [signoff] },
      "compliance",
    );
    expect(r?.reasonCode).toBe("COMPLIANCE_UNSIGNED");
  });

  it("COMPLIANCE_UNSIGNED when the reviewer is unnamed", () => {
    const signoff = complianceSignoff("sgn_2", { reviewerName: "   " });
    const r = codeFor(
      { course: { id: COURSE, decayClass: "medium", regulatedClaims: true }, signoffs: [signoff] },
      "compliance",
    );
    expect(r?.reasonCode).toBe("COMPLIANCE_UNSIGNED");
  });

  it("passes compliance with a named, in-territory sign-off", () => {
    const signoff = complianceSignoff("sgn_3", { reviewerName: "Ana Lima" });
    const r = codeFor(
      { course: { id: COURSE, decayClass: "medium", regulatedClaims: true }, signoffs: [signoff] },
      "compliance",
    );
    expect(r?.status).toBe("pass");
    expect(r?.evidenceIds).toEqual(["sgn_3"]);
  });

  it("PARTNER_NONE when no partner is declared", () => {
    expect(codeFor({ partners: [] }, "partner")?.reasonCode).toBe("PARTNER_NONE");
  });

  it("PARTNER_NONE when the only partner is not contactable", () => {
    const r = codeFor({ partners: [{ ...PARTNER, contactable: false }] }, "partner");
    expect(r?.reasonCode).toBe("PARTNER_NONE");
  });

  it("PARTNER_NONE when the partner is in another locale", () => {
    const r = codeFor({ partners: [{ ...PARTNER, locale: "es-MX" }] }, "partner");
    expect(r?.reasonCode).toBe("PARTNER_NONE");
  });

  it("SHELF_LIFE_SHORT when payback outruns the half-life", () => {
    // medium decay halves in 24 months; a 25-month payback window loses.
    const r = codeFor({ requiredPaybackMonths: 25 }, "shelf_life");
    expect(r?.reasonCode).toBe("SHELF_LIFE_SHORT");
  });

  it("passes shelf life exactly at the half-life", () => {
    expect(codeFor({ requiredPaybackMonths: 24 }, "shelf_life")?.status).toBe("pass");
  });

  it("uses the decay class from the course, not a fixed number", () => {
    expect(
      codeFor(
        { course: { id: COURSE, decayClass: "fast", regulatedClaims: false }, requiredPaybackMonths: 10 },
        "shelf_life",
      )?.reasonCode,
    ).toBe("SHELF_LIFE_SHORT");
    expect(
      codeFor(
        { course: { id: COURSE, decayClass: "slow", regulatedClaims: false }, requiredPaybackMonths: 48 },
        "shelf_life",
      )?.status,
    ).toBe("pass");
  });

  it("counts every blocked gate independently", () => {
    const report = evaluateGates(
      baseInput({ rights: [], clearances: [], partners: [], channelPort: emptyPort }),
    );
    expect(report.allPass).toBe(false);
    expect(report.blockedCount).toBe(4);
  });
});

/* ----------------------------------------------- canonical channel matrix */

describe("CANONICAL_CHANNEL_MATRIX holds through the channel gate", () => {
  for (const row of canonical.CANONICAL_CHANNEL_MATRIX) {
    it(`${row.channel} ${row.eligible ? "accepts" : "rejects"} ${row.tier}`, () => {
      const r = channelGate(
        baseInput({ edition: { id: EDITION, tier: row.tier, channel: row.channel } }),
      );
      expect(r.status).toBe(row.eligible ? "pass" : "blocked");
      expect(r.reasonCode).toBe(row.eligible ? "CHANNEL_OK" : "CHANNEL_TIER_REJECTED");
      expect(r.ruleSnapshotId).toBe(`chr_${row.channel}`);
    });
  }

  it("resolves eligibility only through the injected port", () => {
    const seen: string[] = [];
    const spy: ChannelEligibilityPort = (q) => {
      seen.push(`${q.channel}@${q.on}`);
      return port(q);
    };
    channelGate(baseInput({ channelPort: spy }));
    expect(seen).toEqual(["hotmart_marketplace@2026-10-01"]);
  });

  it("respects the effective dating the port applies", () => {
    const future: ChannelEligibilityPort = ({ channel, on }) =>
      RULES.find((r) => r.channel === channel && r.effectiveFrom <= on && on <= "2026-09-30");
    expect(channelGate(baseInput({ channelPort: future })).reasonCode).toBe("CHANNEL_NO_RULE");
  });
});

/* ------------------------------------------- no gate feeds a numeric score */

describe("no gate output participates in any score", () => {
  it("carries no numeric field anywhere on the GateResult surface", () => {
    const results = [
      ...evaluateGates(baseInput()).results,
      ...evaluateGates(
        baseInput({ rights: [], clearances: [], partners: [], channelPort: emptyPort, requiredPaybackMonths: 999 }),
      ).results,
    ];
    expect(results.length).toBeGreaterThan(0);
    for (const r of results) {
      for (const [key, value] of Object.entries(r)) {
        expect(typeof value, `${r.gate}.${key} must not be numeric`).not.toBe("number");
        expect(typeof value).not.toBe("bigint");
        if (Array.isArray(value)) {
          for (const v of value) expect(typeof v).toBe("string");
        }
      }
      // A blocked gate is a hard stop, not a score of zero.
      expect(Object.keys(r)).not.toContain("weight");
      expect(Object.keys(r)).not.toContain("score");
      expect(Object.keys(r)).not.toContain("severity");
    }
  });

  it("the report exposes a count of blockers and nothing that could be summed into a rank", () => {
    const report = evaluateGates(baseInput());
    expect(Object.keys(report).sort()).toEqual(
      ["allPass", "blockedCount", "editionId", "evaluated", "results"].sort(),
    );
    // blockedCount is a count of hard stops, never a weight: it is not money.
    expect(() => money(BigInt(report.blockedCount))).not.toThrow();
  });
});
