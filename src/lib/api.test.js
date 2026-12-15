import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const payload = {
  submitted_at_client: "2026-12-15T10:00:00.000Z",
  question_order: "Q3 Q1 Q2",
  comment: "",
  lang: "kk",
  Q1: 4, Q2: 2, Q3: 3, Q4: 3, Q5: 5, Q6: 1, Q7: 2, Q8: 3, Q9: 4, Q10: 2, Q11: 5,
  age: "21-23", gender: "Female", region: "Urban area", education: "Bachelor's", news: "TV",
};

async function load(env) {
  vi.resetModules();
  vi.unstubAllEnvs();
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
  return import("./api.js");
}

let fetchMock;
beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("provider choice", () => {
  it("is test mode without configuration", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    const api = await load({ VITE_SUPABASE_URL: "", VITE_SUPABASE_ANON_KEY: "", VITE_ENDPOINT: "" });
    expect(api.PROVIDER).toBe("demo");
    expect(api.IS_DEMO).toBe(true);
    expect(await api.submitSurvey(payload)).toEqual({ saved: false });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("needs both the Supabase URL and the key", async () => {
    expect((await load({ VITE_SUPABASE_URL: "https://x.supabase.co", VITE_SUPABASE_ANON_KEY: "", VITE_ENDPOINT: "" })).PROVIDER).toBe("demo");
  });
  it("prefers Supabase over Apps Script", async () => {
    const api = await load({ VITE_SUPABASE_URL: "https://x.supabase.co", VITE_SUPABASE_ANON_KEY: "k", VITE_ENDPOINT: "https://script.google.com/x/exec" });
    expect(api.PROVIDER).toBe("supabase");
    expect(api.IS_DEMO).toBe(false);
  });
});

describe("toRow", () => {
  it("maps the payload to the columns of public.responses", async () => {
    const { toRow } = await load({});
    expect(toRow(payload)).toEqual({
      question_order: "Q3 Q1 Q2", lang: "kk", comment: null,
      q1: 4, q2: 2, q3: 3, q4: 3, q5: 5, q6: 1, q7: 2, q8: 3, q9: 4, q10: 2, q11: 5,
      age: "21-23", gender: "Female", region: "Urban area", education: "Bachelor's", news: "TV",
    });
    expect(toRow({ ...payload, comment: "Больше прозрачности" }).comment).toBe("Больше прозрачности");
    expect(Object.keys(toRow(payload))).not.toContain("submitted_at_client");
  });
});

describe("Supabase mode", () => {
  const env = { VITE_SUPABASE_URL: "https://abc.supabase.co/", VITE_SUPABASE_ANON_KEY: "sb_publishable_123", VITE_ENDPOINT: "" };

  it("inserts one row without asking for it back", async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 201 });
    const api = await load(env);
    expect(await api.submitSurvey(payload)).toEqual({ saved: true });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://abc.supabase.co/rest/v1/responses");
    expect(init.method).toBe("POST");
    expect(init.headers.Prefer).toBe("return=minimal");
    expect(init.headers.apikey).toBe("sb_publishable_123");
    expect(init.headers.Authorization).toBeUndefined(); // publishable keys are not JWTs
    expect(JSON.parse(init.body).q5).toBe(5);
  });
  it("sends legacy JWT keys as a bearer token too", async () => {
    fetchMock.mockResolvedValue({ ok: true });
    const api = await load({ ...env, VITE_SUPABASE_ANON_KEY: "eyJhbGciOi.payload.sig" });
    await api.submitSurvey(payload);
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe("Bearer eyJhbGciOi.payload.sig");
  });
  it("throws when Supabase refuses the row, so the page can show an error", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 400 });
    const api = await load(env);
    await expect(api.submitSurvey(payload)).rejects.toThrow(/400/);
  });
  it("reads aggregates through the get_aggregate function", async () => {
    const agg = { ok: true, n: 12, ready: true, minN: 10 };
    fetchMock.mockResolvedValue({ ok: true, json: async () => agg });
    const api = await load(env);
    expect(await api.fetchAggregate()).toEqual(agg);
    expect(fetchMock.mock.calls[0][0]).toBe("https://abc.supabase.co/rest/v1/rpc/get_aggregate");
  });
  it("returns null when aggregates cannot be loaded", async () => {
    const api = await load(env);
    fetchMock.mockResolvedValue({ ok: false, status: 500 });
    expect(await api.fetchAggregate()).toBeNull();
    fetchMock.mockRejectedValue(new Error("offline"));
    expect(await api.fetchAggregate()).toBeNull();
  });
});

describe("Apps Script mode", () => {
  it("still posts the original payload with no-cors", async () => {
    fetchMock.mockResolvedValue({});
    const api = await load({ VITE_SUPABASE_URL: "", VITE_SUPABASE_ANON_KEY: "", VITE_ENDPOINT: "https://script.google.com/x/exec" });
    expect(api.PROVIDER).toBe("sheets");
    await api.submitSurvey(payload);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://script.google.com/x/exec");
    expect(init.mode).toBe("no-cors");
    expect(JSON.parse(init.body).Q5).toBe(5);
  });
});
