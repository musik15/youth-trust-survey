// Sign-up and sign-in with email and password through Supabase Auth (its REST interface, no extra library).
// The session lives in localStorage and is refreshed shortly before it expires.
import { useEffect, useState } from "react";
import { SUPABASE_URL, keyHeaders } from "./backend.js";

const STORAGE_KEY = "sb-session";
const listeners = new Set();
let refreshing = null;

export class AuthError extends Error {
  constructor(code, message) {
    super(message || code);
    this.code = code;
  }
}

function read() {
  try {
    const s = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return s && s.access_token && s.refresh_token ? s : null;
  } catch {
    return null;
  }
}
let session = read();

function save(s) {
  session = s;
  try {
    if (s) localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* storage can be blocked: the user stays signed in until the page is closed */
  }
  listeners.forEach((f) => f(session));
}

export const getSession = () => session;

const toSession = (d) => ({
  access_token: d.access_token,
  refresh_token: d.refresh_token,
  expires_at: d.expires_at || Math.floor(Date.now() / 1000) + (d.expires_in || 3600),
  user: { id: d.user && d.user.id, email: d.user && d.user.email },
});

// Supabase Auth reports errors in two shapes (error_code / msg, or error / error_description).
function errorCode(data) {
  if (typeof data.error_code === "string") return data.error_code;
  const text = String(data.msg || data.error_description || data.message || "");
  if (/invalid login credentials/i.test(text)) return "invalid_credentials";
  if (/already registered/i.test(text)) return "user_already_exists";
  if (/password should be at least|weak/i.test(text)) return "weak_password";
  if (/rate limit/i.test(text)) return "over_email_send_rate_limit";
  return "unknown";
}

async function authPost(path, body, token) {
  let res;
  try {
    res = await fetch(`${SUPABASE_URL}/auth/v1${path}`, { method: "POST", headers: keyHeaders(token), body: JSON.stringify(body || {}) });
  } catch {
    throw new AuthError("network");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new AuthError(errorCode(data), data.msg || data.error_description || data.message);
  return data;
}

// Returns { signedIn: true } or, when the project requires e-mail confirmation, { signedIn: false }.
export async function signUp(email, password) {
  const data = await authPost("/signup", { email, password });
  if (data.access_token) {
    save(toSession(data));
    return { signedIn: true };
  }
  return { signedIn: false };
}

export async function signIn(email, password) {
  save(toSession(await authPost("/token?grant_type=password", { email, password })));
}

export async function signOut() {
  const token = session && session.access_token;
  save(null);
  if (token) authPost("/logout", {}, token).catch(() => {});
}

export function refreshSession() {
  if (!session) return Promise.resolve(false);
  if (!refreshing) {
    refreshing = authPost("/token?grant_type=refresh_token", { refresh_token: session.refresh_token })
      .then((d) => {
        save(toSession(d));
        return true;
      })
      .catch((e) => {
        if (e.code !== "network") save(null); // the refresh token is no longer valid
        return false;
      })
      .finally(() => {
        refreshing = null;
      });
  }
  return refreshing;
}

// The token to send with a request, refreshed first when it is about to expire. null when signed out.
export async function getAccessToken() {
  if (!session) return null;
  if (session.expires_at - 60 < Date.now() / 1000) await refreshSession();
  return session ? session.access_token : null;
}

export function useSession() {
  const [s, setS] = useState(session);
  useEffect(() => {
    listeners.add(setS);
    setS(session);
    return () => listeners.delete(setS);
  }, []);
  return s;
}
