import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseHash } from "./router.js";
import { fileSafe, surveyToCsv } from "./csv.js";

describe("parseHash", () => {
  it.each([
    ["", { name: "home" }],
    ["#/", { name: "home" }],
    ["#/youth-trust", { name: "course" }],
    ["#/youth-trust/", { name: "course" }],
    ["#/login", { name: "auth", mode: "login" }],
    ["#/signup", { name: "auth", mode: "signup" }],
    ["#/my", { name: "dashboard" }],
    ["#/my/new", { name: "editor", id: null }],
    ["#/my/abc-123", { name: "manage", id: "abc-123" }],
    ["#/my/abc-123/edit", { name: "editor", id: "abc-123" }],
    ["#/s/a1b2c3d4", { name: "take", slug: "a1b2c3d4" }],
    ["#/s/a1b2c3d4/results", { name: "results", slug: "a1b2c3d4" }],
    ["#/s/a1b2c3d4?utm=x", { name: "take", slug: "a1b2c3d4" }],
    ["#/nope", { name: "notfound" }],
    ["#/s", { name: "notfound" }],
    ["#/my/x/y", { name: "notfound" }],
  ])("%j", (hash, route) => expect(parseHash(hash)).toEqual(route));
});

describe("surveyToCsv", () => {
  const exp = {
    questions: [
      { id: "q1", type: "scale", text: "I trust the university" },
      { id: "q2", type: "single", text: 'Pick "one", please' },
      { id: "q3", type: "multi", text: "Clubs" },
    ],
    rows: [
      { id: 1, created_at: "2026-12-15T10:00:00Z", answers: { q1: 4, q2: "Bus, fast", q3: ["Chess", "Music"] } },
      { id: 2, created_at: "2026-12-15T11:00:00Z", answers: { q1: 2, q2: "=HYPERLINK(1)" } },
    ],
  };
  const csv = surveyToCsv(exp);
  const lines = csv.replace("﻿", "").trim().split("\r\n");

  it("starts with a BOM so Excel reads UTF-8", () => expect(csv.charCodeAt(0)).toBe(0xfeff));
  it("has a header and one line per response", () => {
    expect(lines).toHaveLength(3);
    expect(lines[0]).toBe('response_id,submitted_at,Q1: I trust the university,"Q2: Pick ""one"", please",Q3: Clubs');
  });
  it("quotes commas and joins several choices", () => {
    expect(lines[1]).toBe('1,2026-12-15T10:00:00Z,4,"Bus, fast","Chess; Music"');
  });
  it("leaves skipped questions empty and neutralises formulas", () => {
    expect(lines[2]).toBe("2,2026-12-15T11:00:00Z,2,'=HYPERLINK(1),");
  });
  it("makes a safe file name", () => {
    expect(fileSafe('Мой опрос: "кампус" / 2026')).toBe("Мой-опрос-кампус-2026");
    expect(fileSafe("///")).toBe("survey");
  });
});

// ---- auth and RPC calls with a fake fetch ----
const ENV = { VITE_SUPABASE_URL: "https://abc.supabase.co", VITE_SUPABASE_ANON_KEY: "sb_publishable_1" };
let store;
let fetchMock;

async function load() {
  vi.resetModules();
  for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v);
  const auth = await import("./auth.js");
  const platform = await import("./platform.js");
  return { auth, platform };
}
const reply = (status, body) => ({ ok: status < 400, status, json: async () => body, text: async () => (body === undefined ? "" : JSON.stringify(body)) });
const session = (extra = {}) => ({
  access_token: "tok1", refresh_token: "ref1", expires_in: 3600, user: { id: "u1", email: "a@b.co" }, ...extra,
});

beforeEach(() => {
  store = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  });
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("auth", () => {
  it("signs in and keeps the session", async () => {
    const { auth } = await load();
    fetchMock.mockResolvedValue(reply(200, session()));
    await auth.signIn("a@b.co", "secret1");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://abc.supabase.co/auth/v1/token?grant_type=password");
    expect(JSON.parse(init.body)).toEqual({ email: "a@b.co", password: "secret1" });
    expect(auth.getSession().user.email).toBe("a@b.co");
    expect(JSON.parse(store.get("sb-session")).access_token).toBe("tok1");
  });

  it("restores the session after a reload", async () => {
    store.set("sb-session", JSON.stringify({ access_token: "t", refresh_token: "r", expires_at: 9999999999, user: { id: "u", email: "x@y.z" } }));
    const { auth } = await load();
    expect(auth.getSession().user.email).toBe("x@y.z");
  });

  it("ignores a broken stored session", async () => {
    store.set("sb-session", "{not json");
    const { auth } = await load();
    expect(auth.getSession()).toBeNull();
  });

  it("sign-up returns signedIn true when the project does not need confirmation", async () => {
    const { auth } = await load();
    fetchMock.mockResolvedValue(reply(200, session()));
    expect(await auth.signUp("a@b.co", "secret1")).toEqual({ signedIn: true });
    expect(auth.getSession()).not.toBeNull();
  });

  it("sign-up returns signedIn false when e-mail confirmation is switched on", async () => {
    const { auth } = await load();
    fetchMock.mockResolvedValue(reply(200, { id: "u1", email: "a@b.co" }));
    expect(await auth.signUp("a@b.co", "secret1")).toEqual({ signedIn: false });
    expect(auth.getSession()).toBeNull();
  });

  it.each([
    [{ error_code: "invalid_credentials", msg: "Invalid login credentials" }, "invalid_credentials"],
    [{ error: "invalid_grant", error_description: "Invalid login credentials" }, "invalid_credentials"],
    [{ msg: "User already registered" }, "user_already_exists"],
    [{ error_code: "weak_password", msg: "Password should be at least 6 characters." }, "weak_password"],
    [{ msg: "something odd" }, "unknown"],
  ])("maps the error %j to %s", async (body, code) => {
    const { auth } = await load();
    fetchMock.mockResolvedValue(reply(400, body));
    await expect(auth.signIn("a@b.co", "x")).rejects.toMatchObject({ code });
  });

  it("reports a network failure", async () => {
    const { auth } = await load();
    fetchMock.mockRejectedValue(new Error("offline"));
    await expect(auth.signIn("a@b.co", "x")).rejects.toMatchObject({ code: "network" });
  });

  it("signing out clears the session at once", async () => {
    const { auth } = await load();
    fetchMock.mockResolvedValue(reply(200, session()));
    await auth.signIn("a@b.co", "secret1");
    await auth.signOut();
    expect(auth.getSession()).toBeNull();
    expect(store.has("sb-session")).toBe(false);
  });

  it("refreshes a token that is about to expire", async () => {
    store.set("sb-session", JSON.stringify({ access_token: "old", refresh_token: "r1", expires_at: Math.floor(Date.now() / 1000) + 10, user: { id: "u", email: "x@y.z" } }));
    const { auth } = await load();
    fetchMock.mockResolvedValue(reply(200, session({ access_token: "new", refresh_token: "r2" })));
    expect(await auth.getAccessToken()).toBe("new");
    expect(fetchMock.mock.calls[0][0]).toBe("https://abc.supabase.co/auth/v1/token?grant_type=refresh_token");
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ refresh_token: "r1" });
  });

  it("signs out when the refresh token is rejected", async () => {
    store.set("sb-session", JSON.stringify({ access_token: "old", refresh_token: "bad", expires_at: 1, user: { id: "u", email: "x@y.z" } }));
    const { auth } = await load();
    fetchMock.mockResolvedValue(reply(400, { error_code: "refresh_token_not_found" }));
    expect(await auth.getAccessToken()).toBeNull();
    expect(auth.getSession()).toBeNull();
  });
});

describe("api calls", () => {
  it("sends a visitor's call with the key only", async () => {
    const { platform } = await load();
    fetchMock.mockResolvedValue(reply(200, { title: "T" }));
    expect(await platform.api.getPublic("abc")).toEqual({ title: "T" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://abc.supabase.co/rest/v1/rpc/get_survey_public");
    expect(JSON.parse(init.body)).toEqual({ p_slug: "abc" });
    expect(init.headers.apikey).toBe("sb_publishable_1");
    expect(init.headers.Authorization).toBeUndefined();
  });

  it("sends the signed-in user's token", async () => {
    store.set("sb-session", JSON.stringify({ access_token: "tokX", refresh_token: "r", expires_at: 9999999999, user: { id: "u", email: "x@y.z" } }));
    const { platform } = await load();
    fetchMock.mockResolvedValue(reply(200, []));
    await platform.api.mySurveys();
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe("Bearer tokX");
  });

  it("maps the database error codes", async () => {
    const { platform } = await load();
    fetchMock.mockResolvedValue(reply(400, { code: "P0001", message: "questions_locked" }));
    await expect(platform.api.save({ id: "i", title: "T", questions: [] })).rejects.toMatchObject({ code: "questions_locked", status: 400 });
    fetchMock.mockResolvedValue(reply(403, { code: "42501", message: "permission denied for function my_surveys" }));
    await expect(platform.api.mySurveys()).rejects.toMatchObject({ code: "not_authenticated" });
    fetchMock.mockResolvedValue(reply(500, { message: "Internal Server Error" }));
    await expect(platform.api.mySurveys()).rejects.toMatchObject({ code: "unknown" });
    fetchMock.mockRejectedValue(new Error("offline"));
    await expect(platform.api.mySurveys()).rejects.toMatchObject({ code: "network" });
  });

  it("retries once with a fresh token when the old one was refused", async () => {
    store.set("sb-session", JSON.stringify({ access_token: "old", refresh_token: "r1", expires_at: 9999999999, user: { id: "u", email: "x@y.z" } }));
    const { platform } = await load();
    fetchMock
      .mockResolvedValueOnce(reply(401, { code: "PGRST303", message: "JWT expired" }))
      .mockResolvedValueOnce(reply(200, session({ access_token: "fresh", refresh_token: "r2" })))
      .mockResolvedValueOnce(reply(200, [{ id: 1 }]));
    expect(await platform.api.mySurveys()).toEqual([{ id: 1 }]);
    expect(fetchMock.mock.calls[2][1].headers.Authorization).toBe("Bearer fresh");
  });

  it("names the parameters the SQL functions expect", async () => {
    const { platform } = await load();
    fetchMock.mockResolvedValue(reply(200, {}));
    await platform.api.save({ id: null, title: "T", description: "D", questions: [{ type: "scale", text: "Q?" }] });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ p_id: null, p_title: "T", p_description: "D", p_questions: [{ type: "scale", text: "Q?" }] });
    await platform.api.settings("id1", "open", true);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ p_id: "id1", p_status: "open", p_public_results: true });
    await platform.api.submit("slug1", { q: 3 });
    expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toEqual({ p_slug: "slug1", p_answers: { q: 3 } });
  });

  it("fails clearly without a backend", async () => {
    vi.resetModules();
    vi.stubEnv("VITE_SUPABASE_URL", "");
    vi.stubEnv("VITE_SUPABASE_ANON_KEY", "");
    const { api } = await import("./platform.js");
    await expect(api.mySurveys()).rejects.toMatchObject({ code: "no_backend" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
