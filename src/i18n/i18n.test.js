import { describe, expect, it } from "vitest";
import en from "./en.js";
import ru from "./ru.js";
import kk from "./kk.js";
import { DEMOGRAPHICS, SECTIONS } from "../data/survey.js";

// Every translation must have exactly the same keys as English, and the same {placeholders}.
function shape(o, prefix = "") {
  return Object.entries(o).flatMap(([k, v]) =>
    v && typeof v === "object" && !Array.isArray(v) ? shape(v, `${prefix}${k}.`) : [`${prefix}${k}${Array.isArray(v) ? `[${v.length}]` : ""}`]
  );
}
function placeholders(o) {
  const out = {};
  (function walk(x, p) {
    if (typeof x === "string") out[p] = (x.match(/\{\w+\}/g) || []).sort().join(",");
    else if (Array.isArray(x)) x.forEach((v, i) => walk(v, `${p}[${i}]`));
    else if (x && typeof x === "object") Object.entries(x).forEach(([k, v]) => walk(v, p ? `${p}.${k}` : k));
  })(o, "");
  return out;
}

describe.each([["ru", ru], ["kk", kk]])("%s dictionary", (_, d) => {
  it("has the same keys as English", () => expect(shape(d).sort()).toEqual(shape(en).sort()));
  it("uses the same placeholders", () => expect(placeholders(d)).toEqual(placeholders(en)));
});

describe.each([["en", en], ["ru", ru], ["kk", kk]])("%s content", (_, d) => {
  it("has text for every question and section", () => {
    SECTIONS.forEach((s) => {
      expect(d.sections[s.id]).toHaveLength(2);
      s.questions.forEach((q) => expect(d.q[q]?.length).toBeGreaterThan(10));
    });
  });
  it("labels every demographic option", () => {
    DEMOGRAPHICS.forEach((dm) => dm.options.forEach((o) => expect(d.demo[dm.id].options[o]).toBeTruthy()));
  });
  it("has all five scale labels", () => expect(d.scale).toHaveLength(5));
});
