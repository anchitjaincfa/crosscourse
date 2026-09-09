import { describe, expect, it } from "vitest";
import { money } from "@/contracts";
import {
  calculateWithholding,
  effectiveRatePpm,
  parseDeclaredRatePpm,
  withholdingAmount,
} from "./withholding";

describe("withholding arithmetic", () => {
  it("multiplies in minor units and truncates toward zero", () => {
    // 2138 x 15% = 320.7 minor units. Truncation never withholds more than declared.
    expect(withholdingAmount(money(2_138), 150_000).minor).toBe("320");
    expect(withholdingAmount(money(3_564), 93_545).minor).toBe("333");
    expect(withholdingAmount(money(0), 300_000).minor).toBe("0");
    expect(withholdingAmount(money(10_000), 0).minor).toBe("0");
  });

  it("stays exact on a magnitude that would lose precision as a float", () => {
    // 9_007_199_254_740_993 minor units is above Number.MAX_SAFE_INTEGER.
    const basis = money("9007199254740993");
    expect(withholdingAmount(basis, 1_000_000).minor).toBe("9007199254740993");
    expect(withholdingAmount(basis, 500_000).minor).toBe("4503599627370496");
  });

  it("keeps basis = amount + net at every rate", () => {
    for (const rate of [0, 1, 50_000, 150_000, 333_333, 1_000_000]) {
      const calc = calculateWithholding(money(2_138), rate);
      expect(BigInt(calc.amount.minor) + BigInt(calc.netAfterWithholding.minor)).toBe(2_138n);
    }
  });

  it("refuses a non-integer or negative rate rather than clamping it", () => {
    expect(() => withholdingAmount(money(1_000), 12.5)).toThrow();
    expect(() => withholdingAmount(money(1_000), -1)).toThrow();
  });

  it("derives an effective rate so a counterparty can check a declared amount", () => {
    expect(effectiveRatePpm(money(2_138), money(320))).toBe(149_672);
    expect(effectiveRatePpm(money(0), money(0))).toBeNull();
  });

  it("parses only an integer ppm inside range", () => {
    expect(parseDeclaredRatePpm("150000")).toBe(150_000);
    expect(parseDeclaredRatePpm(" 0 ")).toBe(0);
    expect(parseDeclaredRatePpm("15.5")).toBeNull();
    expect(parseDeclaredRatePpm("-5")).toBeNull();
    expect(parseDeclaredRatePpm("1000001")).toBeNull();
    expect(parseDeclaredRatePpm("")).toBeNull();
    expect(parseDeclaredRatePpm(null)).toBeNull();
  });
});
