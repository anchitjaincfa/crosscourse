import { describe, expect, it } from "vitest";
import {
  FORBIDDEN_CLAIMS_SCOPE_NOTE,
  QUALITY_CHECK_LABEL,
  asId,
  isoDate,
  type AssetClearance,
  type Provenance,
  type SourceAsset,
} from "@/contracts";
import {
  clearanceCompleteness,
  forbiddenClaimsKeyword,
  glossaryConsistency,
  nativeReviewerSignoff,
  timingFit,
} from "./quality";

const prov: Provenance = { kind: "declared", sourceAsOf: isoDate("2026-09-01") };
const asset = (id: string): SourceAsset => ({
  id,
  courseId: asId<"Course">("crs_1"),
  kind: "stock_image",
  description: `asset ${id}`,
  sublicensable: "unknown",
});
const clearance = (assetId: string, status: AssetClearance["status"]): AssetClearance => ({
  id: asId<"AssetClearance">(`clr_${assetId}`),
  tenantId: asId<"Tenant">("tnt_demo"),
  editionId: asId<"Edition">("edn_1"),
  sourceAssetId: assetId,
  status,
  provenance: prov,
});

describe("timing_fit", () => {
  it("measures the worst overrun ratio and passes a clean fit", () => {
    const r = timingFit({
      expansionFactor: 1.0,
      segments: [{ id: "s1", sourceSeconds: 10, slotSeconds: 12 }],
    });
    expect(r.kind).toBe("timing_fit");
    expect(r.status).toBe("pass");
    expect(r.measured).toBeCloseTo(10 / 12, 6);
    expect(r.threshold).toBe(1.05);
  });

  it("warns inside the band and fails above it", () => {
    const warn = timingFit({
      expansionFactor: 1.1,
      segments: [{ id: "s1", sourceSeconds: 10, slotSeconds: 10 }],
    });
    expect(warn.status).toBe("warn");
    expect(warn.measured).toBeCloseTo(1.1, 6);

    const fail = timingFit({
      expansionFactor: 1.3,
      segments: [{ id: "s1", sourceSeconds: 10, slotSeconds: 10 }],
    });
    expect(fail.status).toBe("fail");
    expect(fail.findings).toEqual(["s1: 1.300"]);
  });

  it("reports the worst segment, never an average that hides it", () => {
    const r = timingFit({
      expansionFactor: 1.2,
      segments: [
        { id: "ok", sourceSeconds: 10, slotSeconds: 30 },
        { id: "bad", sourceSeconds: 10, slotSeconds: 9 },
      ],
    });
    expect(r.status).toBe("fail");
    expect(r.detail).toContain("segment bad");
    expect(r.findings).toHaveLength(1);
  });

  it("is pending, not passing, with nothing to measure", () => {
    expect(timingFit({ expansionFactor: 1.15, segments: [] }).status).toBe("pending");
  });
});

describe("glossary_consistency", () => {
  const glossary = { "counterparty": "contraparte", "BATNA": "MAPAN" };

  it("passes when every approved term is rendered as approved", () => {
    const r = glossaryConsistency(glossary, [
      { id: "s1", sourceText: "Know your counterparty.", translatedText: "Conheca sua contraparte." },
      { id: "s2", sourceText: "Your BATNA matters.", translatedText: "Sua MAPAN importa." },
    ]);
    expect(r.status).toBe("pass");
    expect(r.measured).toBe(0);
    expect(r.findings).toEqual([]);
  });

  it("counts violations and names the offending terms", () => {
    const r = glossaryConsistency(glossary, [
      { id: "s1", sourceText: "Know your counterparty.", translatedText: "Conheca seu parceiro." },
      { id: "s2", sourceText: "The counterparty and your BATNA.", translatedText: "O parceiro e sua alternativa." },
    ]);
    expect(r.measured).toBe(3);
    expect(r.status).toBe("fail");
    expect(r.findings.join(" ")).toContain("counterparty");
    expect(r.findings.join(" ")).toContain("BATNA");
    expect(r.findings.join(" ")).toContain("s1");
    expect(r.findings.join(" ")).toContain("s2");
  });

  it("ignores terms the source segment never used", () => {
    const r = glossaryConsistency(glossary, [
      { id: "s1", sourceText: "Nothing relevant here.", translatedText: "Nada relevante aqui." },
    ]);
    expect(r.measured).toBe(0);
  });
});

describe("clearance_completeness", () => {
  it("is the share of source assets carrying a decision", () => {
    const r = clearanceCompleteness(
      [asset("a1"), asset("a2"), asset("a3"), asset("a4"), asset("a5")],
      [clearance("a1", "cleared"), clearance("a2", "replace"), clearance("a3", "cleared"), clearance("a4", "cleared")],
    );
    expect(r.measured).toBeCloseTo(0.8, 6);
    expect(r.status).toBe("warn");
    expect(r.findings).toEqual(["a5: asset a5"]);
  });

  it("does not count a decision recorded as missing", () => {
    const r = clearanceCompleteness([asset("a1"), asset("a2")], [clearance("a1", "missing"), clearance("a2", "cleared")]);
    expect(r.measured).toBeCloseTo(0.5, 6);
    expect(r.status).toBe("fail");
  });

  it("passes at full coverage, including a course with no assets", () => {
    expect(clearanceCompleteness([asset("a1")], [clearance("a1", "cleared")]).status).toBe("pass");
    expect(clearanceCompleteness([], []).measured).toBe(1);
  });
});

describe("forbidden_claims_keyword", () => {
  it("carries the scope note and never claims comprehension", () => {
    const r = forbiddenClaimsKeyword([{ id: "copy", text: "A course about negotiation." }]);
    expect(r.detail).toContain(FORBIDDEN_CLAIMS_SCOPE_NOTE);
    expect(r.status).toBe("pass");
    expect(QUALITY_CHECK_LABEL.forbidden_claims_keyword).toContain("keyword-level");
  });

  it("finds income guarantees, certification claims and regulated advice", () => {
    const r = forbiddenClaimsKeyword([
      { id: "a", text: "Guaranteed income in 30 days, risk-free." },
      { id: "b", text: "Officially certified by us." },
      { id: "c", text: "Personal financial advice included." },
    ]);
    expect(r.measured).toBe(4);
    expect(r.findings.some((f) => f.includes("income_guarantee"))).toBe(true);
    expect(r.findings.some((f) => f.includes("certification_claim"))).toBe(true);
    expect(r.findings.some((f) => f.includes("regulated_advice"))).toBe(true);
  });

  it("warns rather than fails: a string match is not a judgement", () => {
    const r = forbiddenClaimsKeyword([{ id: "a", text: "We never promise guaranteed income." }]);
    expect(r.status).toBe("warn");
    expect(r.detail).toContain("A named native reviewer sign-off is the actual quality gate.");
  });
});

describe("native_reviewer_signoff", () => {
  it("is pending until a named reviewer has signed", () => {
    expect(nativeReviewerSignoff(undefined).status).toBe("pending");
    expect(nativeReviewerSignoff({ reviewerName: "Ana Lima" }).status).toBe("pending");
    expect(nativeReviewerSignoff({ signedAt: "2026-10-01" }).status).toBe("pending");
    expect(nativeReviewerSignoff({ reviewerName: "  ", signedAt: "2026-10-01" }).status).toBe("pending");
  });

  it("passes only with both a name and a signature date", () => {
    const r = nativeReviewerSignoff({ reviewerName: "Ana Lima", signedAt: "2026-10-01" });
    expect(r.status).toBe("pass");
    expect(r.detail).toContain("Ana Lima");
  });
});

describe("the deleted checks stay deleted", () => {
  it("ships no semantic-drift or cultural-adequacy score", async () => {
    const mod = await import("./quality");
    const names = Object.keys(mod).join(" ").toLowerCase();
    for (const banned of ["semantic", "drift", "cultural", "adequacy", "naturalness"]) {
      expect(names).not.toContain(banned);
    }
  });
});
