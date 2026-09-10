import { describe, expect, it } from "vitest";
import { createRng, deriveSeed, toSeed } from "./rng";

describe("LCG", () => {
  it("reproduces the recurrence exactly", () => {
    const seed = 1;
    const rng = createRng(seed);
    let x = seed;
    for (let i = 0; i < 50; i += 1) {
      x = (Math.imul(1664525, x) + 1013904223) >>> 0;
      expect(rng.nextUint32()).toBe(x);
    }
  });

  it("gives the same stream for the same seed, forever", () => {
    const a = createRng(20260908);
    const b = createRng(20260908);
    for (let i = 0; i < 1000; i += 1) expect(a.next()).toBe(b.next());
  });

  it("gives a different stream for a different seed", () => {
    const a = createRng(1);
    const b = createRng(2);
    const sa = Array.from({ length: 64 }, () => a.next());
    const sb = Array.from({ length: 64 }, () => b.next());
    expect(sa).not.toEqual(sb);
  });

  it("stays strictly inside (0, 1)", () => {
    const rng = createRng(7);
    let min = 1;
    let max = 0;
    for (let i = 0; i < 200_000; i += 1) {
      const u = rng.next();
      if (u < min) min = u;
      if (u > max) max = u;
    }
    expect(min).toBeGreaterThan(0);
    expect(max).toBeLessThan(1);
  });

  it("reset replays the stream", () => {
    const rng = createRng(99);
    const first = Array.from({ length: 32 }, () => rng.next());
    rng.reset();
    expect(Array.from({ length: 32 }, () => rng.next())).toEqual(first);
  });

  it("normalises seeds into uint32 without producing NaN", () => {
    expect(toSeed(-1)).toBe(4294967295);
    expect(toSeed(1.9)).toBe(1);
    expect(toSeed(Number.NaN)).toBe(0);
    expect(Number.isFinite(createRng(Number.POSITIVE_INFINITY).next())).toBe(true);
  });

  it("derives stable child seeds", () => {
    expect(deriveSeed(5, "tornado")).toBe(deriveSeed(5, "tornado"));
    expect(deriveSeed(5, "tornado")).not.toBe(deriveSeed(5, "draws"));
  });
});
