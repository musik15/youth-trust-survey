import { describe, expect, it } from "vitest";
import { MIN_GROUP, compareGroups, defaultLinked, groupName, splittable, suggestGroups } from "./breakdown.js";

const questions = [
  { id: "a", type: "scale", text: "I like it", options: null },
  { id: "g", type: "single", text: "Gender", options: ["Female", "Male"] },
  { id: "c", type: "multi", text: "Clubs", options: ["Chess", "Music"] },
  { id: "s", type: "single", text: "Transport", options: ["Bus", "Walk"] },
];
const row = (g, a, c, s) => ({ answers: { g, a, ...(c ? { c } : {}), ...(s ? { s } : {}) } });
const rows = [
  ...[5, 4, 4, 3, 4].map((a) => row("Female", a, ["Chess"], "Bus")),
  ...[2, 2, 1, 3, 2].map((a, i) => row("Male", a, i < 2 ? ["Chess", "Music"] : ["Music"], i === 0 ? "Walk" : null)),
  row("Male", 5, null, null), // a sixth man, skipped two questions
  { answers: { a: 3 } }, // skipped the grouping question: in no group
];
const exp = { questions, rows };

describe("compareGroups", () => {
  const F = { g: ["Female"] };
  const M = { g: ["Male"] };
  const r = compareGroups(exp, ["g"], [F, M]);
  it("counts the people in each group and leaves the linked questions out", () => {
    expect(r.groups).toEqual([{ n: 5, shown: true }, { n: 6, shown: true }]);
    expect(r.questions.map((q) => q.id)).toEqual(["a", "c", "s"]);
  });
  it("gives means for scales, counts and shares of those who answered for choices", () => {
    expect(r.questions[0].cells[0].mean).toBeCloseTo(4, 5);
    expect(r.questions[0].cells[1].mean).toBeCloseTo(15 / 6, 5);
    expect(r.questions[1].cells[1]).toEqual({ answered: 5, counts: [2, 5], shares: [40, 100] });
    expect(r.questions[2].cells[1]).toEqual({ answered: 1, counts: [0, 1], shares: [0, 100] });
  });
  it("joins conditions with AND between questions and OR inside one", () => {
    const x = compareGroups(exp, ["g", "s"], [{ g: ["Female"], s: ["Bus"] }, { g: ["Male"], s: ["Bus"] }, { g: ["Female", "Male"], s: [] }, {}], 1);
    expect(x.groups.map((g) => g.n)).toEqual([5, 0, 11, 12]);
    expect(x.questions.map((q) => q.id)).toEqual(["a", "c"]);
  });
  it("hides a group smaller than the minimum", () => {
    const small = compareGroups({ questions, rows: rows.slice(0, 7) }, ["g"], [F, M]);
    expect(small.groups[1]).toEqual({ n: 2, shown: false });
    expect(small.questions.every((q) => q.cells[1] === null && q.cells[0] !== null)).toBe(true);
    expect(MIN_GROUP).toBe(5);
  });
  it("rounds shares half up", () => {
    const eight = Array.from({ length: 8 }, (_, i) => row("Female", 3, i < 1 ? ["Chess"] : ["Music"]));
    expect(compareGroups({ questions, rows: eight }, ["g"], [F]).questions[1].cells[0].shares).toEqual([13, 88]);
  });
});

describe("groups", () => {
  it("suggests the biggest combinations in option order", () => {
    expect(suggestGroups(exp, ["g"])).toEqual([{ g: ["Female"] }, { g: ["Male"] }]);
    expect(suggestGroups(exp, ["g", "s"])).toEqual([{ g: ["Female"], s: ["Bus"] }, { g: ["Male"], s: ["Walk"] }]);
    expect(suggestGroups(exp, ["g", "s"], 1)).toEqual([{ g: ["Female"], s: ["Bus"] }]);
    expect(suggestGroups(exp, [])).toEqual([]);
  });
  it("names a group by its conditions", () => {
    expect(groupName({ g: ["Female"], s: ["Bus", "Walk"] }, ["g", "s"], "Everyone")).toBe("Female · Bus, Walk");
    expect(groupName({ g: [] }, ["g"], "Everyone")).toBe("Everyone");
  });
  it("links the last two single-choice questions but always leaves one to compare", () => {
    expect(defaultLinked(questions)).toEqual(["g", "s"]);
    expect(defaultLinked([questions[1], questions[3]])).toEqual(["s"]);
    expect(defaultLinked([questions[1]])).toEqual([]);
    expect(defaultLinked([questions[0], questions[2]])).toEqual([]);
    expect(splittable(questions).map((q) => q.id)).toEqual(["g", "s"]);
  });
});

import { crosstab, profile } from "./breakdown.js";

describe("profile", () => {
  it("counts people per option of every single-choice question and skips empty options", () => {
    const p = profile({ questions: [...questions, { id: "z", type: "single", text: "Empty", options: ["x", "y"] }], rows });
    expect(p.map((q) => q.id)).toEqual(["g", "s", "z"]);
    expect(p[0]).toEqual({ id: "g", text: "Gender", total: 11, rows: [{ label: "Female", count: 5, pct: 45 }, { label: "Male", count: 6, pct: 55 }] });
    expect(p[1].rows).toEqual([{ label: "Bus", count: 5, pct: 83 }, { label: "Walk", count: 1, pct: 17 }]);
    expect(p[2]).toEqual({ id: "z", text: "Empty", total: 0, rows: [] });
  });
});

describe("crosstab", () => {
  const x = crosstab({ questions, rows }, "g", "s");
  it("counts people who answered both questions, with totals", () => {
    expect(x.rowLabels).toEqual(["Female", "Male"]);
    expect(x.colLabels).toEqual(["Bus", "Walk"]);
    expect(x.cells).toEqual([[5, 0], [0, 1]]);
    expect(x.rowTotals).toEqual([5, 1]);
    expect(x.colTotals).toEqual([5, 1]);
    expect(x.total).toBe(6);
  });
  it("needs two different questions", () => {
    expect(crosstab({ questions, rows }, "g", "g")).toBeNull();
    expect(crosstab({ questions, rows }, "g", "nope")).toBeNull();
  });
});

import { chartData, pieFits } from "./breakdown.js";

describe("chartData", () => {
  it("covers everyone when there are no groups", () => {
    const d = chartData(exp, "g");
    expect(d.series).toEqual([{ index: 0, answered: 11, counts: [5, 6], shares: [45, 55], mean: null }]);
  });
  it("gives the distribution and the mean of a scale per group", () => {
    const d = chartData(exp, "a", [{ g: ["Female"] }, { g: ["Male"] }]);
    expect(d.options).toEqual([1, 2, 3, 4, 5]);
    expect(d.series[0].counts).toEqual([0, 0, 1, 3, 1]);
    expect(d.series[1].counts).toEqual([1, 3, 1, 0, 1]);
    expect(d.series[1].mean).toBeCloseTo(2.5, 5);
  });
  it("never returns a small group", () => {
    const d = chartData({ questions, rows: rows.slice(0, 7) }, "a", [{ g: ["Male"] }, { g: ["Female"] }]);
    expect(d.hidden).toEqual([0]);
    expect(d.series.map((s) => s.index)).toEqual([1]);
  });
  it("allows a pie only for parts of a whole", () => {
    expect(pieFits(chartData(exp, "g"))).toBe(true);
    expect(pieFits(chartData(exp, "a"))).toBe(true);
    expect(pieFits(chartData(exp, "c"))).toBe(false);
    expect(chartData(exp, "nope")).toBeNull();
  });
});
