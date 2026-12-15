// Runs schema.sql and platform.sql on a real PostgreSQL engine (PGlite) with Supabase-like roles and checks who may
// do what: creators, visitors, other creators, and the public API keys.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const read = (f) => readFileSync(new URL(f, import.meta.url), "utf8");

let db;
let alice;
let bob;

beforeAll(async () => {
  db = new PGlite();
  // What Supabase already provides: the two API roles, the auth schema with auth.uid(), and default grants on new objects.
  await db.exec(`
    create role anon nologin; create role authenticated nologin;
    create schema auth;
    create table auth.users (id uuid primary key default gen_random_uuid(), email text);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated;
    grant usage on schema public to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant all on functions to anon, authenticated;
    alter default privileges in schema public grant all on sequences to anon, authenticated;
  `);
  await db.exec(read("./schema.sql"));
  await db.exec(read("./platform.sql"));
  alice = (await db.query("insert into auth.users (email) values ('alice@example.com') returning id")).rows[0].id;
  bob = (await db.query("insert into auth.users (email) values ('bob@example.com') returning id")).rows[0].id;
}, 60000);
afterAll(() => db.close());
beforeEach(async () => {
  await db.exec("reset role; truncate public.survey_responses restart identity; delete from public.survey_questions; delete from public.surveys;");
});

// Runs one statement as a role ("anon" = visitor, "authenticated" = signed in as `uid`).
async function run(role, uid, sql, params = []) {
  await db.exec(`set role ${role}`);
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [uid ?? ""]);
  try {
    return (await db.query(sql, params)).rows;
  } finally {
    await db.exec("reset role");
  }
}
const fn = (name, argSql) => async (role, uid, ...args) =>
  (await run(role, uid, `select public.${name}(${argSql}) as r`, args))[0].r;

const saveSurvey = fn("save_survey", "$1::uuid, $2, $3, $4::jsonb");
const settings = fn("update_survey_settings", "$1::uuid, $2, $3");
const mySurveys = fn("my_surveys", "");
const getMine = fn("get_my_survey", "$1::uuid");
const del = fn("delete_survey", "$1::uuid");
const exportSurvey = fn("survey_export", "$1");
const getPublic = fn("get_survey_public", "$1");
const submit = fn("submit_response", "$1, $2::jsonb");
const results = fn("survey_results", "$1");

const QUESTIONS = [
  { type: "scale", text: "I trust my university administration." },
  { type: "single", text: "How do you get to campus?", options: ["Bus", "Walk", "Car"] },
  { type: "multi", text: "Which clubs do you attend?", options: ["Chess", "Music", "Coding", "Sport"], required: false },
];
const json = (x) => JSON.stringify(x);
const create = async (uid = alice, questions = QUESTIONS, title = "Campus life") =>
  saveSurvey("authenticated", uid, null, title, "A short survey", json(questions));
const publish = async (s, uid = alice, isPublic = false) => settings("authenticated", uid, s.id, "open", isPublic);
const idsOf = async (s) => Object.fromEntries((await getMine("authenticated", alice, s.id)).questions.map((q, i) => [i, q.id]));
const answers = async (s, a) => {
  const ids = await idsOf(s);
  return json(Object.fromEntries(Object.entries(a).map(([i, v]) => [ids[i], v])));
};

describe("setup", () => {
  it("can be run twice", async () => {
    await db.exec(read("./platform.sql"));
  });
});

describe("the public API keys", () => {
  it("cannot touch the tables, as a visitor or as a signed-in user", async () => {
    await create();
    for (const [role, uid] of [["anon", null], ["authenticated", alice]]) {
      for (const t of ["surveys", "survey_questions", "survey_responses"]) {
        await expect(run(role, uid, `select * from public.${t}`)).rejects.toThrow(/permission denied/);
        await expect(run(role, uid, `delete from public.${t}`)).rejects.toThrow(/permission denied/);
      }
      await expect(run(role, uid, "update public.surveys set title = 'x'")).rejects.toThrow(/permission denied/);
      await expect(run(role, uid, "insert into public.survey_responses (survey_id, answers) select id, '{}' from public.surveys")).rejects.toThrow(/permission denied/);
    }
  });

  it("visitors cannot call the creator functions", async () => {
    await expect(saveSurvey("anon", null, null, "Campus life", "", json(QUESTIONS))).rejects.toThrow(/permission denied/);
    await expect(mySurveys("anon", null)).rejects.toThrow(/permission denied/);
    await expect(exportSurvey("anon", null, "abc")).rejects.toThrow(/permission denied/);
  });

  it("nobody can call the helpers", async () => {
    await expect(run("anon", null, "select survey_private.new_slug()")).rejects.toThrow(/permission denied/);
    await expect(run("authenticated", alice, "select survey_private.new_slug()")).rejects.toThrow(/permission denied/);
  });

  it("a signed-in role without a user is turned away", async () => {
    await expect(saveSurvey("authenticated", null, null, "Campus life", "", json(QUESTIONS))).rejects.toThrow(/not_authenticated/);
    await expect(mySurveys("authenticated", null)).rejects.toThrow(/not_authenticated/);
  });
});

describe("creating and editing", () => {
  it("creates a draft with a short link id and saves the questions in order", async () => {
    const s = await create();
    expect(s.slug).toMatch(/^[0-9a-f]{8}$/);
    expect(s.status).toBe("draft");
    expect(s.public_results).toBe(false);
    const mine = await getMine("authenticated", alice, s.id);
    expect(mine.questions.map((q) => [q.type, q.text, q.options, q.required])).toEqual([
      ["scale", "I trust my university administration.", null, true],
      ["single", "How do you get to campus?", ["Bus", "Walk", "Car"], true],
      ["multi", "Which clubs do you attend?", ["Chess", "Music", "Coding", "Sport"], false],
    ]);
    expect(mine.responses).toBe(0);
  });

  it("lists only my surveys, newest first, with response counts", async () => {
    const a1 = await create(alice, QUESTIONS, "First survey");
    const a2 = await create(alice, QUESTIONS, "Second survey");
    await create(bob, QUESTIONS, "Bob's survey");
    const list = await mySurveys("authenticated", alice);
    expect(list.map((x) => x.title)).toEqual(["Second survey", "First survey"]);
    expect(list.every((x) => x.responses === 0)).toBe(true);
    expect(list.map((x) => x.id)).toEqual([a2.id, a1.id]);
    expect((await mySurveys("authenticated", bob)).map((x) => x.title)).toEqual(["Bob's survey"]);
  });

  it("edits title and questions of my own survey", async () => {
    const s = await create();
    await saveSurvey("authenticated", alice, s.id, "  New title  ", "", json([{ type: "scale", text: "Only one question" }]));
    const mine = await getMine("authenticated", alice, s.id);
    expect(mine.title).toBe("New title");
    expect(mine.description).toBeNull();
    expect(mine.questions).toHaveLength(1);
  });

  it("other people cannot read, edit, publish, export or delete it", async () => {
    const s = await create();
    await expect(getMine("authenticated", bob, s.id)).rejects.toThrow(/not_found/);
    await expect(saveSurvey("authenticated", bob, s.id, "Hijacked", "", json(QUESTIONS))).rejects.toThrow(/not_found/);
    await expect(settings("authenticated", bob, s.id, "open", true)).rejects.toThrow(/not_found/);
    await expect(exportSurvey("authenticated", bob, s.slug)).rejects.toThrow(/not_found/);
    await expect(del("authenticated", bob, s.id)).rejects.toThrow(/not_found/);
    expect((await getMine("authenticated", alice, s.id)).title).toBe("Campus life");
  });

  it.each([
    ["a title that is too short", { title: "ab" }, /invalid_title/],
    ["a title that is too long", { title: "x".repeat(121) }, /invalid_title/],
    ["an unknown question type", { questions: [{ type: "text", text: "Tell me everything" }] }, /invalid_question_type/],
    ["a question without text", { questions: [{ type: "scale", text: "  " }] }, /invalid_question_text/],
    ["a list with one option", { questions: [{ type: "single", text: "Pick one", options: ["Only"] }] }, /invalid_options/],
    ["no options at all", { questions: [{ type: "multi", text: "Pick some" }] }, /invalid_options/],
    ["an empty option", { questions: [{ type: "single", text: "Pick one", options: ["A", "  "] }] }, /invalid_options/],
    ["duplicate options", { questions: [{ type: "single", text: "Pick one", options: ["A", "A"] }] }, /duplicate_options/],
    ["13 options", { questions: [{ type: "single", text: "Pick one", options: Array.from({ length: 13 }, (_, i) => `Option ${i}`) }] }, /invalid_options/],
    ["31 questions", { questions: Array.from({ length: 31 }, (_, i) => ({ type: "scale", text: `Question ${i}` })) }, /too_many_questions/],
    ["questions that are not a list", { questions: { type: "scale" } }, /invalid_questions/],
  ])("rejects %s", async (_, patch, error) => {
    const args = { title: "Valid title", questions: QUESTIONS, ...patch };
    await expect(saveSurvey("authenticated", alice, null, args.title, "", json(args.questions))).rejects.toThrow(error);
    expect(await mySurveys("authenticated", alice)).toEqual([]);
  });

  it("allows at most 20 surveys per person", async () => {
    for (let i = 0; i < 20; i++) await create(alice, [], `Survey number ${i}`);
    await expect(create(alice, [], "One too many")).rejects.toThrow(/too_many_surveys/);
    await create(bob, [], "Bob is not limited");
  });

  it("a survey with no questions can be saved as a draft but not opened", async () => {
    const s = await create(alice, [], "Empty for now");
    await expect(settings("authenticated", alice, s.id, "open", false)).rejects.toThrow(/no_questions/);
    await expect(settings("authenticated", alice, s.id, "nonsense", false)).rejects.toThrow(/invalid_status/);
  });

  it("deleting a survey removes its questions and answers", async () => {
    const s = await create();
    await publish(s);
    await submit("anon", null, s.slug, await answers(s, { 0: 4, 1: "Bus" }));
    await del("authenticated", alice, s.id);
    expect((await db.query("select count(*)::int c from public.survey_questions")).rows[0].c).toBe(0);
    expect((await db.query("select count(*)::int c from public.survey_responses")).rows[0].c).toBe(0);
  });
});

describe("opening a survey", () => {
  it("drafts are invisible, open surveys show their questions and nothing about the owner", async () => {
    const s = await create();
    await expect(getPublic("anon", null, s.slug)).rejects.toThrow(/not_found/);
    await publish(s);
    const pub = await getPublic("anon", null, s.slug);
    expect(pub.title).toBe("Campus life");
    expect(pub.questions).toHaveLength(3);
    expect(JSON.stringify(pub)).not.toMatch(/owner|alice|email/i);
    await expect(getPublic("anon", null, "doesnotexist")).rejects.toThrow(/not_found/);
  });
});

describe("answering", () => {
  let s;
  beforeEach(async () => {
    s = await create();
    await publish(s);
  });
  const count = async () => (await db.query("select count(*)::int c from public.survey_responses")).rows[0].c;

  it("saves a valid response from a visitor, without any user id", async () => {
    expect(await submit("anon", null, s.slug, await answers(s, { 0: 5, 1: "Walk", 2: ["Chess", "Coding"] }))).toEqual({ ok: true });
    const row = (await db.query("select * from public.survey_responses")).rows[0];
    expect(Object.keys(row).sort()).toEqual(["answers", "created_at", "id", "survey_id"]);
    const ids = await idsOf(s);
    expect(row.answers).toEqual({ [ids[0]]: 5, [ids[1]]: "Walk", [ids[2]]: ["Chess", "Coding"] });
  });

  it("does not store skipped questions", async () => {
    await submit("anon", null, s.slug, await answers(s, { 0: 3, 1: "Car", 2: [] }));
    const ids = await idsOf(s);
    expect((await db.query("select answers from public.survey_responses")).rows[0].answers).toEqual({ [ids[0]]: 3, [ids[1]]: "Car" });
  });

  it("an optional question may be skipped, a required one may not", async () => {
    await submit("anon", null, s.slug, await answers(s, { 0: 3, 1: "Car" }));
    await submit("anon", null, s.slug, await answers(s, { 0: 3, 1: "Car", 2: [] }));
    expect(await count()).toBe(2);
    await expect(submit("anon", null, s.slug, await answers(s, { 1: "Car" }))).rejects.toThrow(/answer_required/);
    await expect(submit("anon", null, s.slug, await answers(s, { 0: 3 }))).rejects.toThrow(/answer_required/);
    expect(await count()).toBe(2);
  });

  it.each([
    ["scale 6", { 0: 6, 1: "Bus" }],
    ["scale 0", { 0: 0, 1: "Bus" }],
    ["scale 3.5", { 0: 3.5, 1: "Bus" }],
    ["scale as text", { 0: "3", 1: "Bus" }],
    ["scale as list", { 0: [3], 1: "Bus" }],
    ["an option that does not exist", { 0: 3, 1: "Helicopter" }],
    ["a list for a single choice", { 0: 3, 1: ["Bus"] }],
    ["a text for a multiple choice", { 0: 3, 1: "Bus", 2: "Chess" }],
    ["an unknown option in a multiple choice", { 0: 3, 1: "Bus", 2: ["Chess", "Cooking"] }],
    ["the same option twice", { 0: 3, 1: "Bus", 2: ["Chess", "Chess"] }],
  ])("rejects %s", async (_, a) => {
    await expect(submit("anon", null, s.slug, await answers(s, a))).rejects.toThrow(/invalid_answer/);
    expect(await count()).toBe(0);
  });

  it("rejects answers to questions that are not in this survey", async () => {
    const other = await create(bob, [{ type: "scale", text: "Another survey's question" }], "Bob's survey");
    await publish(other, bob);
    const foreign = (await getMine("authenticated", bob, other.id)).questions[0].id;
    const ids = await idsOf(s);
    await expect(submit("anon", null, s.slug, json({ [ids[0]]: 3, [ids[1]]: "Bus", [foreign]: 3 }))).rejects.toThrow(/invalid_answers/);
    await expect(submit("anon", null, s.slug, "[1,2,3]")).rejects.toThrow(/invalid_answers/);
    await expect(submit("anon", null, "nope", "{}")).rejects.toThrow(/not_found/);
  });

  it("a closed survey takes no more answers, a draft does not exist", async () => {
    await settings("authenticated", alice, s.id, "closed", false);
    await expect(submit("anon", null, s.slug, await answers(s, { 0: 3, 1: "Bus" }))).rejects.toThrow(/survey_closed/);
    await settings("authenticated", alice, s.id, "draft", false);
    await expect(submit("anon", null, s.slug, await answers(s, { 0: 3, 1: "Bus" }))).rejects.toThrow(/not_found/);
  });

  it("locks the questions once someone has answered, but not the title", async () => {
    await submit("anon", null, s.slug, await answers(s, { 0: 3, 1: "Bus" }));
    await expect(saveSurvey("authenticated", alice, s.id, "Campus life", "", json(QUESTIONS.slice(0, 2)))).rejects.toThrow(/questions_locked/);
    await expect(saveSurvey("authenticated", alice, s.id, "Campus life", "", json([{ ...QUESTIONS[0], text: "Changed wording" }, ...QUESTIONS.slice(1)]))).rejects.toThrow(/questions_locked/);
    const kept = await saveSurvey("authenticated", alice, s.id, "Renamed survey", "New text", json(QUESTIONS));
    expect(kept.title).toBe("Renamed survey");
    expect((await getMine("authenticated", alice, s.id)).questions).toHaveLength(3);
    expect(await count()).toBe(1);
  });
});

describe("results", () => {
  let s;
  const fill = async (n) => {
    for (let i = 0; i < n; i++) {
      await submit("anon", null, s.slug, await answers(s, { 0: (i % 5) + 1, 1: ["Bus", "Walk", "Car"][i % 3], 2: i % 2 ? ["Chess", "Music"] : i % 4 === 0 ? ["Coding"] : [] }));
    }
  };
  beforeEach(async () => {
    s = await create();
    await publish(s);
  });

  it("the owner sees counts from the first answer", async () => {
    await fill(1);
    const r = await results("authenticated", alice, s.slug);
    expect(r.ready).toBe(true);
    expect(r.owner).toBe(true);
    expect(r.n).toBe(1);
    expect(r.questions[0].counts).toEqual([1, 0, 0, 0, 0]);
  });

  it("counts every question type correctly", async () => {
    await fill(12);
    const r = await results("authenticated", alice, s.slug);
    expect(r.n).toBe(12);
    const [scale, single, multi] = r.questions;
    // i = 0..11 -> scale (i % 5) + 1
    expect(scale.counts).toEqual([3, 3, 2, 2, 2]);
    expect(scale.mean).toBeCloseTo((3 * 1 + 3 * 2 + 2 * 3 + 2 * 4 + 2 * 5) / 12, 2);
    expect(scale.answered).toBe(12);
    expect(single.counts).toEqual([4, 4, 4]);
    expect(single.options).toEqual(["Bus", "Walk", "Car"]);
    // odd i (6 people): Chess + Music; i = 0, 4, 8 (even and divisible by 4): Coding
    expect(multi.counts).toEqual([6, 6, 3, 0]);
    expect(multi.answered).toBe(9);
  });

  it("visitors see nothing until the owner switches public results on", async () => {
    await fill(6);
    await expect(results("anon", null, s.slug)).rejects.toThrow(/forbidden/);
    await expect(results("authenticated", bob, s.slug)).rejects.toThrow(/forbidden/);
    await settings("authenticated", alice, s.id, "open", true);
    const r = await results("anon", null, s.slug);
    expect(r.ready).toBe(true);
    expect(r.owner).toBe(false);
    expect(r.n).toBe(6);
    await settings("authenticated", alice, s.id, "open", false);
    await expect(results("anon", null, s.slug)).rejects.toThrow(/forbidden/);
  });

  it("public results stay hidden below 5 answers", async () => {
    await settings("authenticated", alice, s.id, "open", true);
    await fill(4);
    const r = await results("anon", null, s.slug);
    expect(r).toMatchObject({ ok: true, ready: false, n: 4, minN: 5 });
    expect(r.questions).toBeUndefined();
    await fill(1);
    expect((await results("anon", null, s.slug)).ready).toBe(true);
  });

  it("a draft is never public, whatever the switch says", async () => {
    await settings("authenticated", alice, s.id, "draft", true);
    await expect(results("anon", null, s.slug)).rejects.toThrow(/forbidden/);
    expect((await results("authenticated", alice, s.slug)).owner).toBe(true);
  });

  it("results never contain single responses or timestamps", async () => {
    await settings("authenticated", alice, s.id, "open", true);
    await fill(8);
    const text = JSON.stringify(await results("anon", null, s.slug));
    expect(text).not.toMatch(/created_at|response|owner_id|email/i);
  });

  it("only the owner can export, and gets every answer", async () => {
    await fill(7);
    const exp = await exportSurvey("authenticated", alice, s.slug);
    expect(exp.rows).toHaveLength(7);
    expect(exp.questions).toHaveLength(3);
    expect(exp.rows[0].answers).toBeTypeOf("object");
    expect(exp.rows.map((r) => r.id)).toEqual([...exp.rows.map((r) => r.id)].sort((a, b) => a - b));
    await expect(exportSurvey("authenticated", bob, s.slug)).rejects.toThrow(/not_found/);
  });
});
