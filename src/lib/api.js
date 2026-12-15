// Where answers go. Three modes, picked from the environment variables at build time:
//   1. Supabase (recommended): VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY. See supabase/schema.sql.
//   2. Google Apps Script:     VITE_ENDPOINT. See server/Code.gs.
//   3. Test mode:              nothing set. Answers are only printed to the console and the results page uses demo data.
import { demoAggregate } from "./demoData.js";

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || "").trim().replace(/\/+$/, "");
const SUPABASE_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY || "").trim();
export const ENDPOINT = (import.meta.env.VITE_ENDPOINT || "").trim();

export const PROVIDER = SUPABASE_URL && SUPABASE_KEY ? "supabase" : ENDPOINT ? "sheets" : "demo";
export const IS_DEMO = PROVIDER === "demo";

const Q_IDS = ["Q1", "Q2", "Q3", "Q4", "Q5", "Q6", "Q7", "Q8", "Q9", "Q10", "Q11"];

// The survey payload -> one row of public.responses (column names are lower case).
export function toRow(p) {
  const row = { question_order: p.question_order, lang: p.lang, comment: p.comment ? p.comment : null };
  Q_IDS.forEach((q) => (row[q.toLowerCase()] = p[q]));
  ["age", "gender", "region", "education", "news"].forEach((k) => (row[k] = p[k] ?? null));
  return row;
}

function supabaseHeaders(extra = {}) {
  const h = { apikey: SUPABASE_KEY, "Content-Type": "application/json", ...extra };
  // Legacy anon keys are JWTs and go in Authorization too; the newer "publishable" keys only use the apikey header.
  if (SUPABASE_KEY.startsWith("eyJ")) h.Authorization = `Bearer ${SUPABASE_KEY}`;
  return h;
}

export async function submitSurvey(payload) {
  if (PROVIDER === "demo") {
    console.info("[survey] Test mode (no backend configured). Payload:", payload);
    return { saved: false };
  }
  if (PROVIDER === "supabase") {
    // return=minimal: the public key is not allowed to read rows back, and does not need to.
    const res = await fetch(`${SUPABASE_URL}/rest/v1/responses`, {
      method: "POST",
      headers: supabaseHeaders({ Prefer: "return=minimal" }),
      body: JSON.stringify(toRow(payload)),
    });
    if (!res.ok) throw new Error(`Supabase answered ${res.status}`);
    return { saved: true };
  }
  // Apps Script: POST uses mode "no-cors" and text/plain, so the browser needs no CORS preflight.
  // The response is opaque: a network failure is detected, a server-side error is not.
  await fetch(ENDPOINT, {
    method: "POST",
    mode: "no-cors",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(payload),
  });
  return { saved: true };
}

// Anonymous aggregates for the results page. Resolves to null when they cannot be loaded.
export async function fetchAggregate() {
  if (PROVIDER === "demo") return demoAggregate();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res =
      PROVIDER === "supabase"
        ? await fetch(`${SUPABASE_URL}/rest/v1/rpc/get_aggregate`, {
            method: "POST",
            headers: supabaseHeaders(),
            body: "{}",
            signal: ctrl.signal,
          })
        : await fetch(ENDPOINT, { signal: ctrl.signal });
    if (!res.ok) return null;
    const data = await res.json();
    return data && data.ok ? data : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
