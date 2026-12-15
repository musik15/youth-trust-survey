// Calls to the survey functions in supabase/platform.sql. The browser never touches the tables, only these functions.
import { refreshSession, getAccessToken } from "./auth.js";
import { HAS_SUPABASE, SUPABASE_URL, keyHeaders } from "./backend.js";

export class ApiError extends Error {
  constructor(code, status) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

// The database raises plain error codes ("not_found", "questions_locked", ...). Anything else becomes "unknown".
function codeOf(res, data) {
  const msg = data && typeof data.message === "string" ? data.message : "";
  if (/^[a-z_]+$/.test(msg)) return msg;
  if (res.status === 401 || res.status === 403 || /permission denied/i.test(msg)) return "not_authenticated";
  return "unknown";
}

async function rpc(name, args = {}, retry = true) {
  if (!HAS_SUPABASE) throw new ApiError("no_backend", 0);
  const token = await getAccessToken();
  let res;
  try {
    res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, { method: "POST", headers: keyHeaders(token), body: JSON.stringify(args) });
  } catch {
    throw new ApiError("network", 0);
  }
  if (res.status === 401 && token && retry && (await refreshSession())) return rpc(name, args, false);
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    /* not JSON */
  }
  if (!res.ok) throw new ApiError(codeOf(res, data), res.status);
  return data;
}

export const api = {
  mySurveys: () => rpc("my_surveys"),
  getMine: (id) => rpc("get_my_survey", { p_id: id }),
  save: ({ id, title, description, questions }) =>
    rpc("save_survey", { p_id: id || null, p_title: title, p_description: description || "", p_questions: questions }),
  settings: (id, status, publicResults) => rpc("update_survey_settings", { p_id: id, p_status: status, p_public_results: publicResults }),
  remove: (id) => rpc("delete_survey", { p_id: id }),
  exportSurvey: (slug) => rpc("survey_export", { p_slug: slug }),
  getPublic: (slug) => rpc("get_survey_public", { p_slug: slug }),
  submit: (slug, answers) => rpc("submit_response", { p_slug: slug, p_answers: answers }),
  results: (slug) => rpc("survey_results", { p_slug: slug }),
};
