import { describe, expect, it } from "vitest";
import { binOf, computeScores, groupOf, groupShares, percentLower } from "./scores.js";

describe("computeScores", () => {
  it("reverses Q3 for the trust index", () => {
    const a = { Q1: 5, Q2: 5, Q3: 1, Q4: 5, Q10: 5, Q11: 5 };
    expect(computeScores(a)).toEqual({ trust: 5, engagement: 5 });
    expect(computeScores({ ...a, Q1: 1, Q2: 1, Q3: 5, Q4: 1, Q10: 1, Q11: 1 })).toEqual({ trust: 1, engagement: 1 });
  });
  it("averages", () => {
    expect(computeScores({ Q1: 4, Q2: 2, Q3: 3, Q4: 3, Q10: 2, Q11: 5 })).toEqual({ trust: 3, engagement: 3.5 });
  });
});

describe("binOf", () => {
  it("covers 1 to 5 with 16 bins", () => {
    expect(binOf(1)).toBe(0);
    expect(binOf(1.24)).toBe(0);
    expect(binOf(1.25)).toBe(1);
    expect(binOf(4.99)).toBe(15);
    expect(binOf(5)).toBe(15);
  });
});

describe("percentLower", () => {
  const bins = new Array(16).fill(0);
  bins[0] = 10;
  bins[8] = 10;
  it("counts people below and half of the same bin", () => {
    expect(percentLower(1, bins)).toBe(25);
    expect(percentLower(3, bins)).toBe(75);
    expect(percentLower(5, bins)).toBe(100); // top bin is empty: everyone scored lower
  });
  it("returns null without data", () => expect(percentLower(3, new Array(16).fill(0))).toBeNull());
});

describe("groups", () => {
  it("maps answers", () => {
    expect([1, 2, 3, 4, 5].map(groupOf)).toEqual([0, 0, 1, 2, 2]);
  });
  it("shares", () => expect(groupShares([1, 1, 2, 3, 3])).toEqual([20, 20, 60]));
});
