// A local stand-in for Supabase, so the whole site works on your computer without an account:
//   npm run dev:local
// It runs the real supabase/schema.sql and supabase/platform.sql on PostgreSQL (PGlite, in memory) and speaks
// the same two HTTP interfaces the site uses (Auth and RPC). Data disappears when you stop it.
// A demo user is created for you: demo@example.com / demo1234, with one published survey and some answers.
//
//   node supabase/local-server.mjs --no-vite     only the database, on http://localhost:54321
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import { PGlite } from "@electric-sql/pglite";

const PORT = Number(process.env.PORT || 54321);
const EXPIRES = Number(process.env.TOKEN_SECONDS || 3600); // shorten it to test token refresh
const CONFIRM_EMAIL = process.env.CONFIRM_EMAIL === "1"; // pretend the project requires e-mail confirmation
const read = (f) => readFileSync(new URL(f, import.meta.url), "utf8");

const db = new PGlite();
await db.exec(`
  create role anon nologin; create role authenticated nologin;
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text unique);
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

// One database connection: run requests one after another.
let chain = Promise.resolve();
const exclusive = (fn) => (chain = chain.then(fn, fn));

/* ---------- Auth ---------- */
const users = new Map(); // email -> { id, password }
const access = new Map(); // access token -> { id, email, exp }
const refresh = new Map(); // refresh token -> { id, email }

function newSession(u) {
  const a = `mock.${randomUUID()}`;
  const r = randomUUID();
  const exp = Math.floor(Date.now() / 1000) + EXPIRES;
  access.set(a, { id: u.id, email: u.email, exp });
  refresh.set(r, { id: u.id, email: u.email });
  return { access_token: a, token_type: "bearer", expires_in: EXPIRES, expires_at: exp, refresh_token: r, user: { id: u.id, email: u.email } };
}

async function createUser(email, password) {
  const id = (await db.query("insert into auth.users (email) values ($1) returning id", [email])).rows[0].id;
  users.set(email, { id, email, password });
  return users.get(email);
}

function authRoute(req, url, body) {
  const fail = (status, error_code, msg) => [status, { code: status, error_code, msg }];
  if (url.pathname === "/auth/v1/signup") {
    const email = String(body.email || "").trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(email)) return fail(422, "validation_failed", "Unable to validate email address: invalid format");
    if (String(body.password || "").length < 6) return fail(422, "weak_password", "Password should be at least 6 characters.");
    if (users.has(email)) return fail(422, "user_already_exists", "User already registered");
    return exclusive(async () => {
      const u = await createUser(email, body.password);
      return CONFIRM_EMAIL ? [200, { id: u.id, email: u.email }] : [200, newSession(u)];
    });
  }
  if (url.pathname === "/auth/v1/token") {
    const grant = url.searchParams.get("grant_type");
    if (grant === "password") {
      const u = users.get(String(body.email || "").trim().toLowerCase());
      if (!u || u.password !== body.password) return fail(400, "invalid_credentials", "Invalid login credentials");
      return [200, newSession(u)];
    }
    if (grant === "refresh_token") {
      const r = refresh.get(body.refresh_token);
      if (!r) return fail(400, "refresh_token_not_found", "Invalid Refresh Token");
      refresh.delete(body.refresh_token);
      return [200, newSession(r)];
    }
  }
  if (url.pathname === "/auth/v1/logout") return [204, null];
  return fail(404, "not_found", "Unknown auth route");
}

/* ---------- RPC (what PostgREST does for supabase.rpc / fetch) ---------- */
function bearerUser(req) {
  const m = /^Bearer (mock\.[\w-]+)$/.exec(req.headers.authorization || "");
  if (!m) return { user: null };
  const s = access.get(m[1]);
  if (!s) return { error: { message: "JWT invalid" } };
  if (s.exp < Date.now() / 1000) return { error: { code: "PGRST303", message: "JWT expired" } };
  return { user: s };
}

async function asRole(user, fn) {
  await db.exec(`set role ${user ? "authenticated" : "anon"}`);
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user ? user.id : ""]);
  try {
    return await fn();
  } finally {
    await db.exec("reset role");
  }
}

async function callRpc(name, body, user) {
  if (!/^[a-z_]+$/.test(name)) return [404, { message: "not found" }];
  const params = (
    await db.query(
      `select p.parameter_name as n, p.udt_name as t
         from information_schema.parameters p
         join information_schema.routines r on r.specific_name = p.specific_name and r.specific_schema = p.specific_schema
        where r.routine_schema = 'public' and r.routine_name = $1 and p.parameter_mode = 'IN'
        order by p.ordinal_position`,
      [name]
    )
  ).rows;
  const used = params.filter((p) => Object.prototype.hasOwnProperty.call(body, p.n));
  const sql = `select public.${name}(${used.map((p, i) => `${p.n} => $${i + 1}::${p.t}`).join(", ")}) as r`;
  const values = used.map((p) => (body[p.n] === null ? null : p.t === "jsonb" || p.t === "json" ? JSON.stringify(body[p.n]) : body[p.n]));
  try {
    const rows = await asRole(user, async () => (await db.query(sql, values)).rows);
    return [200, rows[0].r];
  } catch (e) {
    const message = String(e.message || e);
    if (/permission denied/i.test(message)) return [user ? 403 : 401, { code: "42501", message }];
    return [400, { code: "P0001", message }];
  }
}

async function insertResponse(body, user) {
  const cols = Object.keys(body);
  try {
    await asRole(user, () =>
      db.query(`insert into public.responses (${cols.join(",")}) values (${cols.map((_, i) => `$${i + 1}`).join(",")})`, cols.map((c) => body[c]))
    );
    return [201, null];
  } catch (e) {
    return [400, { code: "23514", message: String(e.message || e) }];
  }
}

/* ---------- HTTP ---------- */
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "apikey, authorization, content-type, prefer, x-client-info",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

http
  .createServer(async (req, res) => {
    const send = (status, body) => {
      res.writeHead(status, { ...cors, "Content-Type": "application/json" });
      res.end(body == null ? "" : JSON.stringify(body));
    };
    if (req.method === "OPTIONS") return send(204);
    const chunks = [];
    for await (const c of req) chunks.push(c);
    let body = {};
    try {
      body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString() || "{}") : {};
    } catch {
      return send(400, { message: "bad json" });
    }
    const url = new URL(req.url, `http://localhost:${PORT}`);
    try {
      if (!req.headers.apikey) return send(401, { message: "No API key found in request" });
      if (url.pathname.startsWith("/auth/v1/")) {
        const [status, out] = await authRoute(req, url, body);
        return send(status, out);
      }
      const who = bearerUser(req);
      if (who.error) return send(401, who.error);
      const m = /^\/rest\/v1\/rpc\/(\w+)$/.exec(url.pathname);
      if (m && req.method === "POST") {
        const [status, out] = await exclusive(() => callRpc(m[1], body, who.user));
        return send(status, out);
      }
      if (url.pathname === "/rest/v1/responses" && req.method === "POST") {
        const [status, out] = await exclusive(() => insertResponse(body, who.user));
        return send(status, out);
      }
      return send(404, { message: "not found" });
    } catch (e) {
      console.error(e);
      return send(500, { message: String(e.message || e) });
    }
  })
  .listen(PORT, async () => {
    await seed();
    console.log(`\nLocal Supabase stand-in on http://localhost:${PORT} (data lives in memory)`);
    console.log("Demo account: demo@example.com / demo1234\n");
    if (!process.argv.includes("--no-vite")) startVite();
  });

/* ---------- Demo data ---------- */
async function seed() {
  const demo = await createUser("demo@example.com", "demo1234");
  const call = (user, name, sql, values) =>
    asRole(user, async () => (await db.query(`select public.${name}(${sql}) as r`, values)).rows[0].r);
  const survey = await call(demo, "save_survey", "null, $1, $2, $3::jsonb", [
    "Campus life",
    "Five quick questions about studying and student clubs. Anonymous.",
    JSON.stringify([
      { type: "scale", text: "I feel that my opinion matters at the university." },
      { type: "single", text: "How do you usually get to campus?", options: ["Bus", "Walk", "Car", "Bike"] },
      { type: "multi", text: "Which clubs would you join?", options: ["Chess", "Music", "Coding", "Sport", "Theatre"], required: false },
      { type: "scale", text: "The campus Wi-Fi is good enough for my studies." },
    ]),
  ]);
  await call(demo, "update_survey_settings", "$1::uuid, 'open', true", [survey.id]);
  const mine = await call(demo, "get_my_survey", "$1::uuid", [survey.id]);
  const ids = mine.questions.map((q) => q.id);
  const rnd = (() => {
    let s = 7;
    return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  })();
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  for (let i = 0; i < 14; i++) {
    const answers = { [ids[0]]: 1 + Math.floor(rnd() * 5), [ids[1]]: pick(["Bus", "Bus", "Walk", "Car", "Bike"]), [ids[3]]: 1 + Math.floor(rnd() * 5) };
    if (rnd() > 0.3) answers[ids[2]] = ["Chess", "Music", "Coding", "Sport", "Theatre"].filter(() => rnd() > 0.65);
    await call(null, "submit_response", "$1, $2::jsonb", [survey.slug, JSON.stringify(answers)]);
  }
}

function startVite() {
  const require = createRequire(import.meta.url);
  const vite = require.resolve("vite/bin/vite.js");
  const child = spawn(process.execPath, [vite, ...process.argv.slice(2).filter((a) => a !== "--no-vite")], {
    stdio: "inherit",
    env: { ...process.env, VITE_SUPABASE_URL: `http://localhost:${PORT}`, VITE_SUPABASE_ANON_KEY: "local-demo-key" },
  });
  child.on("exit", (code) => process.exit(code ?? 0));
  process.on("SIGINT", () => child.kill("SIGINT"));
}
