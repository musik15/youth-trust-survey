// Runs server/Code.gs inside a VM with a fake Google Sheet, so the backend can be tested without Google.
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { BINS, binOf, computeScores } from "../src/lib/scores.js";

const source = readFileSync(new URL("./Code.gs", import.meta.url), "utf8");

function load() {
  const rows = [];
  const sheet = {
    getLastRow: () => rows.length,
    getLastColumn: () => (rows[0] ? rows[0].length : 0),
    appendRow: (r) => rows.push(r),
    getRange: (r, c, nr, nc) => ({ getValues: () => rows.slice(r - 1, r - 1 + nr).map((x) => x.slice(c - 1, c - 1 + nc)) }),
  };
  const ctx = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheets: () => [sheet] }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: {
      createTextOutput: (s) => ({ s, setMimeType() { return this; }, getContent() { return s; } }),
      MimeType: { JSON: "json" },
    },
  };
  vm.createContext(ctx);
  vm.runInContext(source, ctx);
  const post = (payload) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(payload) } }).getContent());
  const get = () => ctx.doGet().getContent();
  return { rows, post, get };
}

const base = {
  question_order: "Q1 Q2",
  Q1: 4, Q2: 2, Q3: 3, Q4: 3, Q5: 5, Q6: 1, Q7: 2, Q8: 3, Q9: 4, Q10: 2, Q11: 5,
  age: "21-23", gender: "Female", region: "Urban area", education: "Bachelor's", news: "Social media",
  comment: "", lang: "ru",
};

describe("doPost", () => {
  it("writes a header row and one data row", () => {
    const { rows, post } = load();
    expect(post(base)).toEqual({ ok: true });
    expect(rows).toHaveLength(2);
    const [header, row] = rows;
    expect(row[header.indexOf("Q5")]).toBe(5);
    expect(row[header.indexOf("lang")]).toBe("ru");
    expect(row[header.indexOf("age")]).toBe("21-23");
  });
  it("blanks invalid likert values and unknown options", () => {
    const { rows, post } = load();
    post({ ...base, Q1: 9, Q2: "x", Q3: 2.5, age: "hacker", lang: "xx" });
    const [h, r] = rows;
    ["Q1", "Q2", "Q3", "age", "lang"].forEach((k) => expect(r[h.indexOf(k)]).toBe(""));
  });
  it("drops a bad comment but keeps the answers, and says why", () => {
    const { rows, post } = load();
    post({ ...base, comment: "this is fucking stupid survey" });
    const [h, r] = rows;
    expect(r[h.indexOf("comment")]).toBe("");
    expect(r[h.indexOf("comment_flag")]).toBe("offensive");
    expect(r[h.indexOf("Q5")]).toBe(5);
  });
  it("keeps a good comment (Russian and Kazakh)", () => {
    const { rows, post } = load();
    post({ ...base, comment: "Больше прозрачности и обратная связь от чиновников" });
    post({ ...base, comment: "Жастардың пікірі ескерілуі тиіс, ұлттық қорғаныс үшін" });
    expect(rows[1][rows[0].indexOf("comment_flag")]).toBe("");
    expect(rows[2][rows[0].indexOf("comment_flag")]).toBe("");
    expect(rows[2][rows[0].indexOf("comment")]).toContain("Жастардың");
  });
  it("neutralises spreadsheet formulas", () => {
    const { rows, post } = load();
    post({ ...base, comment: "=IMPORTXML(\"http://x.y\",\"//a\") is not a real comment but long enough" });
    const [h, r] = rows;
    expect(String(r[h.indexOf("comment")])).not.toMatch(/^=/);
  });
});

describe("doGet", () => {
  it("returns no distributions below the minimum group size", () => {
    const { post, get } = load();
    for (let i = 0; i < 9; i++) post(base);
    const out = JSON.parse(get());
    expect(out).toEqual({ ok: true, n: 9, ready: false, minN: 10 });
  });
  it("returns the same histograms as the client formulas", () => {
    const { post, get } = load();
    const people = [];
    for (let i = 0; i < 40; i++) {
      const p = { ...base };
      ["Q1","Q2","Q3","Q4","Q5","Q6","Q7","Q8","Q9","Q10","Q11"].forEach((q, j) => (p[q] = ((i * 3 + j * 7) % 5) + 1));
      people.push(p);
      post(p);
    }
    const out = JSON.parse(get());
    expect(out.ready).toBe(true);
    expect(out.n).toBe(40);
    const bins = new Array(BINS).fill(0);
    people.forEach((p) => bins[binOf(computeScores(p).trust)]++);
    expect(out.trust.bins).toEqual(bins);
    expect(out.items.Q5.reduce((s, c) => s + c, 0)).toBe(40);
  });
  it("never exposes comments, demographics or single rows", () => {
    const { post, get } = load();
    for (let i = 0; i < 12; i++) post({ ...base, comment: "Больше прозрачности и обратная связь от чиновников" });
    const text = get();
    const out = JSON.parse(text);
    expect(Object.keys(out).sort()).toEqual(["engagement", "items", "minN", "n", "ok", "ready", "trust"]);
    expect(Object.keys(out.items)).toHaveLength(11);
    expect(text).not.toMatch(/comment|Больше|Female|Urban|"age"|gender|timestamp/i);
  });
  it("ignores incomplete rows", () => {
    const { post, get } = load();
    for (let i = 0; i < 12; i++) post(base);
    post({ ...base, Q3: "" });
    expect(JSON.parse(get()).n).toBe(12);
  });
});
