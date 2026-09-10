/**
 * THE CROSS-SURFACE GOLDEN TEST.
 *
 * The bug this file exists to prevent is not a type error and never was. Two
 * Wave-2 agents each built their own `GateInput` for the same `evaluateGates`:
 * different territory derivation (market row vs locale suffix), different
 * payback-month source (a declared twelve months vs a hard zero), different
 * sign-off lookup (two separate `@/corpus` hand-filters). Every one compiled.
 * Both agents' own suites were green. Wired together, `/rights/<id>` and
 * `/studio/<id>` could render DIFFERENT GATE VERDICTS FOR THE SAME EDITION.
 *
 * So the assertion here is not "the gates work". It is: whichever caller asks,
 * the answer is byte-identical. The two callers below are deliberately shaped
 * like the two surfaces — one resolves everything through the shared query, the
 * other reads the rows itself and hands them to the shared construction, which
 * is exactly what `composition/studio/readiness.ts` does — and the reports are
 * compared field for field.
 *
 * It also pins the third divergence directly: the old locale-only territory and
 * the old market-row territory must agree on every committed corpus edition, so
 * closing the seam did not quietly change anyone's verdict.
 */
import { describe, expect, it } from "vitest";
import {
  asId,
  isoInstant,
  type AuthContext,
  type Edition,
  type GateKind,
  type GateReport,
  type GateResult,
} from "@/contracts";
import {
  ASSET_CLEARANCES,
  COMPLIANCE_SIGNOFFS,
  COURSES,
  EDITIONS,
  MARKETS,
  OPPORTUNITIES,
  PARTNERS,
  RIGHTS_DECLARATIONS,
  SOURCE_ASSETS,
  TENANT_ID,
  VOICE_CONSENTS,
} from "@/corpus";
import { evaluateGates } from "@/engine/gates/evaluate";
import { toAuthContext, DEMO_IDENTITIES } from "../auth/identities";
import { EMPTY_CORPUS, type CorpusProvider } from "../corpus-provider";
import { complianceSignoffs, createReadOnlyRepositories } from "../repositories";
import {
  DEFAULT_REQUIRED_PAYBACK_MONTHS,
  composeGateInput,
  gateInputFor,
  resolveGateInput,
  territoryForLocale,
} from "./gate-input";

/** Inside every rights term and every rule's effective window. Same instant the system seam test uses. */
const AT = isoInstant("2026-10-01T12:00:00.000Z");

const CANONICAL = "edn_negotiation_pt_br_v1";
const BLOCKED_ON_COMPLIANCE = "edn_personal_finance_hi_in_v1";

/**
 * The corpus in provider shape. Built here from `@/corpus` rather than imported
 * from a composition layer, because `src/server` may not import
 * `src/composition` — the boundary checker enforces it, and this test would be
 * the file that broke it.
 *
 * `editionParties` is deliberately EMPTY: the only identity used below is the
 * operator, which is not party-scoped, and inventing a party join would be
 * inventing an authorization fact.
 */
const CORPUS: CorpusProvider = {
  ...EMPTY_CORPUS,
  corpusVersion: "gate-input-test",
  tenants: [{ id: TENANT_ID, name: "Crosscourse Demo" }],
  courses: COURSES,
  sourceAssets: SOURCE_ASSETS,
  markets: MARKETS,
  opportunities: OPPORTUNITIES,
  editions: EDITIONS,
  rightsDeclarations: RIGHTS_DECLARATIONS,
  assetClearances: ASSET_CLEARANCES,
  voiceConsents: VOICE_CONSENTS,
  complianceSignoffs: COMPLIANCE_SIGNOFFS,
  partners: PARTNERS,
};

const operator: AuthContext = toAuthContext(DEMO_IDENTITIES[0]!);
const repos = () => createReadOnlyRepositories(operator, CORPUS);

const blocked = (results: readonly GateResult[]): GateKind[] =>
  results.filter((r) => r.status === "blocked").map((r) => r.gate);

/**
 * CALLER ONE — the rights surface's pattern: hand the whole job to the shared
 * query and evaluate whatever it returns.
 */
async function viaSharedQuery(editionId: string): Promise<GateReport | null> {
  const input = await gateInputFor(operator, editionId, {
    repos: repos(),
    corpus: CORPUS,
    evaluatedAt: AT,
  });
  return input === null ? null : evaluateGates(input);
}

/**
 * CALLER TWO — the studio surface's pattern: read the rows through its own
 * repository set, then hand them to the shared construction. This is literally
 * what `gateReportFor` in `composition/studio/readiness.ts` now does, so if the
 * two ever diverge again this test fails before a screen does.
 */
async function viaOwnReads(editionId: string): Promise<GateReport | null> {
  const r = repos();
  const edition = EDITIONS.find((e) => String(e.id) === editionId);
  if (edition === undefined) return null;
  const resolved = await r.editions.get(operator, edition.id);
  if (resolved === null) return null;
  const opportunity = await r.opportunities.get(operator, resolved.opportunityId);
  if (opportunity === null) return null;
  const course = await r.catalog.getCourse(operator, String(opportunity.courseId));
  if (course === null) return null;

  const [declarations, clearances, consent, assets, markets, partners] = await Promise.all([
    r.rights.listDeclarations(operator, resolved.id),
    r.rights.listClearances(operator, resolved.id),
    r.rights.getVoiceConsent(operator, resolved.id),
    r.catalog.listSourceAssets(operator, String(course.id)),
    r.catalog.listMarkets(operator),
    r.partners.list(operator, { locale: opportunity.locale }),
  ]);
  const signoffs = await complianceSignoffs(operator, {
    repos: r,
    corpus: CORPUS,
  }).listComplianceSignoffs(operator, resolved.id);
  const market = markets.find((m) => m.locale === opportunity.locale);

  return evaluateGates(
    composeGateInput({
      edition: resolved,
      opportunity,
      course,
      ...(market === undefined ? {} : { market }),
      evaluatedAt: AT,
      rights: declarations,
      voiceConsents: consent === null ? [] : [consent],
      sourceAssets: assets,
      clearances,
      partners,
      signoffs,
    }),
  );
}

const committedEditions = async (): Promise<readonly Edition[]> => {
  const r = repos();
  const opportunities = await r.opportunities.list(operator);
  const committed = new Set(
    opportunities.filter((o) => o.stage === "committed").map((o) => String(o.id)),
  );
  return EDITIONS.filter((e) => committed.has(String(e.opportunityId)));
};

/* ------------------------------------------------------ the seam, closed */

describe("one edition, two callers, one verdict", () => {
  it("agrees on the canonical edition", async () => {
    const a = await viaSharedQuery(CANONICAL);
    const b = await viaOwnReads(CANONICAL);
    expect(a).not.toBeNull();
    expect(b).toEqual(a);
    expect(a!.evaluated).toBe(true);
    expect(blocked(a!.results)).toEqual([]);
    expect(a!.allPass).toBe(true);
  });

  it("agrees on a BLOCKED edition, down to the reason code and the evidence", async () => {
    const a = await viaSharedQuery(BLOCKED_ON_COMPLIANCE);
    const b = await viaOwnReads(BLOCKED_ON_COMPLIANCE);
    expect(a).not.toBeNull();
    expect(b).toEqual(a);
    expect(blocked(a!.results)).toEqual(["compliance"]);
    const compliance = a!.results.find((g) => g.gate === "compliance");
    expect(compliance?.reasonCode).toBe("COMPLIANCE_UNSIGNED");
  });

  it("agrees on EVERY committed edition in the corpus, not only the two named above", async () => {
    const editions = await committedEditions();
    expect(editions.length).toBeGreaterThan(1);
    for (const edition of editions) {
      const id = String(edition.id);
      const a = await viaSharedQuery(id);
      const b = await viaOwnReads(id);
      expect(b, `callers disagree on ${id}`).toEqual(a);
    }
  });

  it("is deterministic: the same caller asked twice gets the same report", async () => {
    const first = await viaSharedQuery(CANONICAL);
    const second = await viaSharedQuery(CANONICAL);
    expect(second).toEqual(first);
  });
});

/* -------------------------------------------- the three settled decisions */

describe("territory", () => {
  it("prefers the market row and falls back to the locale's region subtag", () => {
    expect(territoryForLocale("pt-BR")).toBe("BR");
    expect(territoryForLocale("es-MX")).toBe("MX");
    // No region at all: the locale itself, uppercased. NOT a wildcard — a
    // missing market row must never widen what a grant is checked against.
    expect(territoryForLocale("ja")).toBe("JA");
  });

  it("agrees with the old locale-only derivation on every committed edition", async () => {
    // The rights layer read the market row; the studio layer read the locale
    // suffix. Unifying them changed no verdict on this corpus, and this is the
    // assertion that says so rather than assuming it.
    const editions = await committedEditions();
    const byLocale = new Map(OPPORTUNITIES.map((o) => [String(o.id), o.locale]));
    const marketByLocale = new Map(MARKETS.map((m) => [m.locale, m]));
    for (const edition of editions) {
      const locale = byLocale.get(String(edition.opportunityId));
      expect(locale).toBeDefined();
      expect(
        territoryForLocale(locale!, marketByLocale.get(locale!)),
        `market-row and locale-only territories differ for ${String(edition.id)}`,
      ).toBe(territoryForLocale(locale!));
    }
  });
});

describe("the declared payback window", () => {
  it("is twelve months, from one place, for every caller", async () => {
    expect(DEFAULT_REQUIRED_PAYBACK_MONTHS).toBe(12);
    const resolved = await resolveGateInput(operator, CANONICAL, {
      repos: repos(),
      corpus: CORPUS,
      evaluatedAt: AT,
    });
    expect(resolved?.input.requiredPaybackMonths).toBe(12);
  });

  it("still honours an explicit figure, for the day a forecast supplies one", async () => {
    const resolved = await resolveGateInput(operator, CANONICAL, {
      repos: repos(),
      corpus: CORPUS,
      evaluatedAt: AT,
      requiredPaybackMonths: 3,
    });
    expect(resolved?.input.requiredPaybackMonths).toBe(3);
  });
});

describe("compliance sign-offs come through the repository", () => {
  it("returns the canonical edition's sign-off, and the compliance gate uses it", async () => {
    const resolved = await resolveGateInput(operator, CANONICAL, {
      repos: repos(),
      corpus: CORPUS,
      evaluatedAt: AT,
    });
    expect(resolved).not.toBeNull();
    expect(resolved!.signoffs.length).toBeGreaterThan(0);
    for (const s of resolved!.signoffs) {
      expect(String(s.editionId)).toBe(CANONICAL);
      expect(s.reviewerName.trim()).not.toBe("");
    }
  });

  it("returns nothing for an edition that does not exist, rather than everything", async () => {
    const reader = complianceSignoffs(operator, { repos: repos(), corpus: CORPUS });
    // A well-formed id that no edition carries. The reader resolves it through
    // `editions.get` and gets null, so it returns nothing — not every row.
    const rows = await reader.listComplianceSignoffs(
      operator,
      asId<"Edition">(`${CANONICAL}_nope`),
    );
    expect(rows).toEqual([]);
  });

  it("returns null from the query for an edition this caller cannot reach", async () => {
    const report = await viaSharedQuery("edn_does_not_exist");
    expect(report).toBeNull();
  });
});
