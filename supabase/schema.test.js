// Runs supabase/schema.sql on a real PostgreSQL engine (PGlite, PostgreSQL compiled to WebAssembly)
// and checks the table rules, the public-key permissions, the comment filter and the aggregates.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { checkComment } from "../src/lib/commentFilter.js";
import { BINS, binOf, computeScores } from "../src/lib/scores.js";

const schema = readFileSync(new URL("./schema.sql", import.meta.url), "utf8");
const Q_IDS = ["Q1", "Q2", "Q3", "Q4", "Q5", "Q6", "Q7", "Q8", "Q9", "Q10", "Q11"];

let db;
beforeAll(async () => {
  db = new PGlite();
  // Supabase already has these roles; a plain Postgres does not.
  await db.exec("create role anon nologin; create role authenticated nologin;");
  // Supabase hands new tables and functions in "public" to these roles by default; the schema must take that away.
  await db.exec(`
    grant usage on schema public to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant all on functions to anon, authenticated;
    alter default privileges in schema public grant all on sequences to anon, authenticated;
  `);
  await db.exec(schema);
}, 60000);
afterAll(() => db.close());
beforeEach(async () => {
  await db.exec("reset role; truncate public.responses restart identity;");
});

const base = {
  question_order: "Q1,Q2",
  q1: 4, q2: 2, q3: 3, q4: 3, q5: 5, q6: 1, q7: 2, q8: 3, q9: 4, q10: 2, q11: 5,
  age: "21-23", gender: "Female", region: "Urban area", education: "Bachelor's", news: "Social media",
  comment: null, lang: "ru",
};

// Inserts the way the website does it: as the public "anon" role.
async function insertAsAnon(row) {
  const cols = Object.keys(row);
  await db.exec("set role anon");
  try {
    await db.query(
      `insert into public.responses (${cols.join(",")}) values (${cols.map((_, i) => "$" + (i + 1)).join(",")})`,
      cols.map((c) => row[c]),
    );
  } finally {
    await db.exec("reset role");
  }
}
const asAnon = async (fn) => {
  await db.exec("set role anon");
  try { return await fn(); } finally { await db.exec("reset role"); }
};
const rows = async () => (await db.query("select * from public.responses order by id")).rows;
const likert = (i) => Object.fromEntries(Q_IDS.map((q, j) => [q.toLowerCase(), ((i * 3 + j * 7) % 5) + 1]));

describe("schema", () => {
  it("can be run twice", async () => {
    await db.exec(schema);
  });
});

describe("saving a response", () => {
  it("accepts a normal response and fills id and created_at", async () => {
    await insertAsAnon(base);
    const [r] = await rows();
    expect(r.q5).toBe(5);
    expect(r.age).toBe("21-23");
    expect(r.lang).toBe("ru");
    expect(Number(r.id)).toBe(1);
    expect(r.created_at).toBeInstanceOf(Date);
    expect(r.comment_flag).toBeNull();
  });

  it.each([
    ["Likert 6", { q1: 6 }],
    ["Likert 0", { q4: 0 }],
    ["missing Likert", { q7: null }],
    ["unknown age", { age: "hacker" }],
    ["unknown gender", { gender: "x" }],
    ["unknown language", { lang: "xx" }],
    ["too long question_order", { question_order: "Q".repeat(101) }],
  ])("rejects %s", async (_, patch) => {
    await expect(insertAsAnon({ ...base, ...patch })).rejects.toThrow();
    expect(await rows()).toHaveLength(0);
  });

  it("leaves demographics empty when they are not sent", async () => {
    const { age, gender, region, education, news, ...rest } = base;
    await insertAsAnon(rest);
    const [r] = await rows();
    expect([r.age, r.gender, r.region, r.education, r.news]).toEqual([null, null, null, null, null]);
  });

  it("does not let the public key set id, created_at or comment_flag", async () => {
    await expect(insertAsAnon({ ...base, id: 999 })).rejects.toThrow(/permission denied|non-DEFAULT/);
    await expect(insertAsAnon({ ...base, comment_flag: "ok" })).rejects.toThrow(/permission denied/);
    await expect(insertAsAnon({ ...base, created_at: "2000-01-01" })).rejects.toThrow(/permission denied/);
  });
});

describe("what the public key cannot do", () => {
  beforeEach(async () => {
    for (let i = 0; i < 3; i++) await insertAsAnon(base);
  });

  it("cannot read the table or the analysis view", async () => {
    await expect(asAnon(() => db.query("select * from public.responses"))).rejects.toThrow(/permission denied/);
    await expect(asAnon(() => db.query("select * from public.responses_scored"))).rejects.toThrow(/permission denied/);
  });

  it("cannot update or delete", async () => {
    await expect(asAnon(() => db.query("update public.responses set q1 = 1"))).rejects.toThrow(/permission denied/);
    await expect(asAnon(() => db.query("delete from public.responses"))).rejects.toThrow(/permission denied/);
    expect(await rows()).toHaveLength(3);
  });

  it("cannot call the comment filter or the trigger function directly", async () => {
    await expect(asAnon(() => db.query("select survey_private.comment_problem('x')"))).rejects.toThrow(/permission denied/);
  });

  it("even with row level security alone nothing would be readable", async () => {
    const p = (await db.query("select polcmd from pg_policy where polrelid = 'public.responses'::regclass")).rows;
    expect(p.map((x) => x.polcmd)).toEqual(["a"]); // "a" = INSERT only
  });
});

describe("comment filter", () => {
  const good = "Больше прозрачности и обратная связь от чиновников";

  it("keeps a good comment", async () => {
    await insertAsAnon({ ...base, comment: good });
    const [r] = await rows();
    expect(r.comment).toBe(good);
    expect(r.comment_flag).toBeNull();
  });

  it.each([
    ["this is fucking stupid survey", "offensive"],
    ["this is f u c k i n g stupid survey", "offensive"],
    ["ваш опрос полная хуйня", "offensive"],
    ["ok", "length"],
    ["visit www.spam.com for money now", "link"],
    ["write me at someone@example.com please", "link"],
    ["aaaaaaaaaaaa bbbb cccc dddd", "gibberish"],
    ["asdfghjkl qwrtpsdf zxcvbnm lkjhg", "gibberish"],
    ["yes yes yes yes yes yes yes", "repeated"],
    ["x ".repeat(600), "length"],
  ])("drops %j and says why (%s), but keeps the answers", async (text, why) => {
    await insertAsAnon({ ...base, comment: text });
    const [r] = await rows();
    expect(r.comment).toBeNull();
    expect(r.comment_flag).toBe(why);
    expect(r.q5).toBe(5);
  });

  it("treats an empty comment as no comment", async () => {
    await insertAsAnon({ ...base, comment: "   " });
    const [r] = await rows();
    expect(r.comment).toBeNull();
    expect(r.comment_flag).toBeNull();
  });

  it("agrees with the browser filter on a mixed set of comments", async () => {
    const same = [
      "Власть не будет слушать молодёжь, пока мы молчим",
      "Люди требуют перемен и честных выборов",
      "I wish it would change, those who recognize the issue stay quiet",
      "It takes a bit chaotic process to get any answer",
      "Небанковский сектор тоже должен отчитываться перед людьми",
      "Жастардың пікірі ескерілуі тиіс, ұлттық қорғаныс үшін",
      "Билікке сенімді арттыру үшін ашықтық көбірек болуы керек",
      "this is sh1t and you know it",
      "какой-то пиздец, а не опрос",
      "вы все суки и мудаки",
      "ЭТО ПОЛНАЯ ХУЙНЯ И ВЫ ЭТО ЗНАЕТЕ",
      "Кәне, мына сауалнама жайлы не ойлайтыныңды айтшы",
    ];
    for (const text of same) {
      const server = (await db.query("select survey_private.comment_problem($1) as p", [text])).rows[0].p;
      expect([text, server !== ""]).toEqual([text, checkComment(text) !== null]);
    }
  });
});

describe("get_aggregate", () => {
  const call = async () => (await asAnon(() => db.query("select public.get_aggregate() as a"))).rows[0].a;

  it("returns no distributions below 10 responses", async () => {
    for (let i = 0; i < 9; i++) await insertAsAnon(base);
    expect(await call()).toEqual({ ok: true, n: 9, ready: false, minN: 10 });
  });

  it("returns the same histograms and counts as the browser formulas", async () => {
    const people = [];
    for (let i = 0; i < 40; i++) {
      const p = { ...base, ...likert(i) };
      people.push(p);
      await insertAsAnon(p);
    }
    const out = await call();
    expect(out.ready).toBe(true);
    expect(out.n).toBe(40);

    const answers = (p) => Object.fromEntries(Q_IDS.map((q) => [q, p[q.toLowerCase()]]));
    const tb = new Array(BINS).fill(0);
    const eb = new Array(BINS).fill(0);
    let ts = 0;
    let es = 0;
    people.forEach((p) => {
      const s = computeScores(answers(p));
      tb[binOf(s.trust)]++;
      eb[binOf(s.engagement)]++;
      ts += s.trust;
      es += s.engagement;
    });
    expect(out.trust.bins).toEqual(tb);
    expect(out.engagement.bins).toEqual(eb);
    expect(out.trust.mean).toBeCloseTo(Math.round((ts / 40) * 100) / 100, 2);
    expect(out.engagement.mean).toBeCloseTo(Math.round((es / 40) * 100) / 100, 2);

    for (const q of Q_IDS) {
      const counts = [0, 0, 0, 0, 0];
      people.forEach((p) => counts[p[q.toLowerCase()] - 1]++);
      expect(out.items[q]).toEqual(counts);
    }
  });

  it("never exposes comments, demographics or single rows", async () => {
    for (let i = 0; i < 12; i++) await insertAsAnon({ ...base, comment: "Больше прозрачности и обратная связь от чиновников" });
    const out = await call();
    expect(Object.keys(out).sort()).toEqual(["engagement", "items", "minN", "n", "ok", "ready", "trust"]);
    expect(Object.keys(out.items)).toHaveLength(11);
    expect(JSON.stringify(out)).not.toMatch(/comment|Больше|Female|Urban|"age"|"gender"|created/i);
  });
});

describe("analysis view", () => {
  it("adds trust, engagement and a trust level (owner only)", async () => {
    await insertAsAnon(base); // trust = (4+2+(6-3)+3)/4 = 3, engagement = (2+5)/2 = 3.5
    await insertAsAnon({ ...base, q1: 1, q2: 1, q3: 5, q4: 1 }); // trust 1 -> low
    await insertAsAnon({ ...base, q1: 5, q2: 5, q3: 1, q4: 5 }); // trust 5 -> high
    const { rows: r } = await db.query("select trust::float, engagement::float, trust_level from public.responses_scored order by id");
    expect(r).toEqual([
      { trust: 3, engagement: 3.5, trust_level: "medium" },
      { trust: 1, engagement: 3.5, trust_level: "low" },
      { trust: 5, engagement: 3.5, trust_level: "high" },
    ]);
  });
});

describe("analysis.sql", () => {
  const analysis = readFileSync(new URL("./analysis.sql", import.meta.url), "utf8");
  // One statement per query; every query ends with ";" at the end of a line.
  const queries = analysis.split(/;\s*\n/).map((q) => q.replace(/^(\s*--.*\n)+/gm, "").trim()).filter(Boolean);

  async function seed(n) {
    const ages = ["18-20", "21-23", "24-26", "27+"];
    const news = ["TV", "Social media", "News websites", "Friends and family", "Other"];
    for (let i = 0; i < n; i++) {
      await insertAsAnon({
        ...base, ...likert(i), age: ages[i % 4], news: news[i % 5], region: i % 3 ? "Urban area" : "Rural area",
        lang: ["en", "ru", "kk"][i % 3],
        comment: i % 7 === 0 ? "Больше прозрачности и обратная связь от чиновников" : i % 11 === 0 ? "this is fucking stupid survey" : null,
      });
    }
  }

  it("has ten queries", () => expect(queries).toHaveLength(10));

  it("every query runs on seeded data, and on an empty table", async () => {
    for (const q of queries) await db.query(q); // empty table
    await seed(60);
    for (const q of queries) {
      const { rows } = await db.query(q);
      expect(rows.length, q.slice(0, 80)).toBeGreaterThan(0);
    }
  });

  it("computes the numbers it claims to", async () => {
    await seed(60);
    const [overview] = (await db.query(queries[0])).rows;
    expect(Number(overview.responses)).toBe(60);
    expect(Number(overview.comments_kept) + Number(overview.comments_rejected)).toBeLessThanOrEqual(60);
    expect(Number(overview.comments_rejected)).toBeGreaterThan(0);

    const byGroup = (await db.query(queries[1])).rows;
    const ageRows = byGroup.filter((r) => r.variable === "age");
    expect(ageRows.map((r) => r.category)).toEqual(["18-20", "21-23", "24-26", "27+"]);
    expect(ageRows.reduce((s, r) => s + Number(r.n), 0)).toBe(60);

    const items = (await db.query(queries[2])).rows;
    expect(items.map((r) => r.item)).toEqual(["Q1", "Q2", "Q3", "Q4", "Q5", "Q6", "Q7", "Q8", "Q9", "Q10", "Q11"]);
    for (const r of items) {
      expect(Number(r.a1_strongly_disagree) + Number(r.a2_disagree) + Number(r.a3_neutral) + Number(r.a4_agree) + Number(r.a5_strongly_agree)).toBe(60);
    }

    const hist = (await db.query(queries[6])).rows;
    expect(hist.reduce((s, r) => s + Number(r.responses), 0)).toBe(60);
  });
});
