// Supabase connection settings, read from the environment at build time.
export const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || "").trim().replace(/\/+$/, "");
export const SUPABASE_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY || "").trim();
export const HAS_SUPABASE = Boolean(SUPABASE_URL && SUPABASE_KEY);

// Legacy anon keys are JWTs and go in Authorization too; the newer "publishable" keys only use the apikey header.
export function keyHeaders(token) {
  const h = { apikey: SUPABASE_KEY, "Content-Type": "application/json" };
  const bearer = token || (SUPABASE_KEY.startsWith("eyJ") ? SUPABASE_KEY : "");
  if (bearer) h.Authorization = `Bearer ${bearer}`;
  return h;
}
