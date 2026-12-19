import { describe, expect, it } from "vitest";
import { MIN_GROUP, breakdown, splittable } from "./breakdown.js";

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

describe("breakdown", () => {
  const r = breakdown(exp, "g");
  it("lists one group per option with its size", () => {
    expect(r.groups).toEqual([
      { label: "Female", n: 5, shown: true },
      { label: "Male", n: 6, shown: true },
    ]);
  });
  it("leaves the grouping question out and keeps the order of the rest", () => {
    expect(r.questions.map((q) => q.id)).toEqual(["a", "c", "s"]);
  });
  it("gives the mean of a scale question in each group", () => {
    expect(r.questions[0].cells[0].mean).toBeCloseTo(4, 5);
    expect(r.questions[0].cells[1].mean).toBeCloseTo(15 / 6, 5);
    expect(r.questions[0].cells[1].answered).toBe(6);
  });
  it("counts several choices and shares of the people who answered", () => {
    const c = r.questions[1];
    expect(c.cells[0]).toMatchObject({ answered: 5, counts: [5, 0], shares: [100, 0] });
    expect(c.cells[1]).toMatchObject({ answered: 5, counts: [2, 5], shares: [40, 100] });
  });
  it("ignores people who skipped a question", () => {
    expect(r.questions[2].cells[1]).toMatchObject({ answered: 1, counts: [0, 1] });
  });
  it("hides a group smaller than the minimum", () => {
    const small = breakdown({ questions, rows: rows.slice(0, 7) }, "g"); // 5 women, 2 men
    expect(small.groups[1]).toEqual({ label: "Male", n: 2, shown: false });
    expect(small.questions.every((q) => q.cells[1] === null)).toBe(true);
    expect(small.questions[0].cells[0]).not.toBeNull();
    expect(MIN_GROUP).toBe(5);
  });
  it("leaves out options nobody chose", () => {
    const one = breakdown({ questions, rows: rows.filter((x) => x.answers.g !== "Male") }, "g");
    expect(one.groups.map((g) => g.label)).toEqual(["Female"]);
    expect(one.questions[0].cells).toHaveLength(1);
  });
  it("rounds shares half up", () => {
    const eight = Array.from({ length: 8 }, (_, i) => row("Female", 3, i < 1 ? ["Chess"] : ["Music"]));
    expect(breakdown({ questions, rows: eight }, "g").questions[1].cells[0].shares).toEqual([13, 88]); // 12.5 and 87.5
  });
  it("returns null for an unknown question and lists the single-choice ones", () => {
    expect(breakdown(exp, "nope")).toBeNull();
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
