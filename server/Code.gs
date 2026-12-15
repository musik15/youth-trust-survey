// Google Apps Script backend for the survey.
//   doPost: validates one response and appends it to the first sheet.
//   doGet:  returns anonymous aggregates (counts and histograms) for the results page.
// Comments, demographics and single responses are never returned by doGet.

const HEADERS = [
  "timestamp", "question_order",
  "Q1","Q2","Q3","Q4","Q5","Q6","Q7","Q8","Q9","Q10","Q11",
  "age","gender","region","education","news","comment","comment_flag","lang"
];
const Q_IDS = ["Q1","Q2","Q3","Q4","Q5","Q6","Q7","Q8","Q9","Q10","Q11"];

// Allowed values for the demographic questions (must match src/data/survey.js).
const ALLOWED = {
  age: ["18-20", "21-23", "24-26", "27+"],
  gender: ["Female", "Male", "Other", "Prefer not to say"],
  region: ["Urban area", "Rural area"],
  education: ["Secondary", "Currently in university", "Bachelor's", "Master's or higher"],
  news: ["TV", "Social media", "News websites", "Friends and family", "Other"],
  lang: ["en", "ru", "kk"]
};

// Aggregates are returned only when at least this many complete responses exist,
// so nobody can work out a single person's answers from a tiny group.
const MIN_N = 10;
const BINS = 16; // histogram of an index from 1 to 5, in steps of 0.25

/* ---------- Comment filter (same rules as src/lib/commentFilter.js) ---------- */

const BAD_EN = /(?<![\p{L}])(?:mother|bull|dip|horse)?(?:f+u+c+k|sh+i+t|b+i+t+c+h|c+u+n+t|nigg|wh+o+r+e|sl+u+t|fagg)|(?<![\p{L}])(?:ass|asshole|arse|dick|cock|prick|retard|retarded)(?![\p{L}])/u;
const BAD_RU = /(?<![\p{L}])(?:(?:за|на|по|вы|от|до|раз|под|при|про|об)?(?:пизд|хуй|хуе|хуя|хуи|ебан|ебал|ебат|ебл|ебу|ебн|говн|дерьм|мудак|мудил|пидор|пидар|шлюх|залуп|долбоеб|гандон|бляд|блят)|(?:сука|суки|суку|сукой|хер|пох|нахер|похер)(?![\p{L}]))/u;

function isOffensive(t) {
  const low = t.toLowerCase().replace(/ё/g, "е").replace(/(\p{L})\1{2,}/gu, "$1$1");
  const norm = low.replace(/1/g, "i").replace(/0/g, "o").replace(/3/g, "e").replace(/\$/g, "s").replace(/@/g, "a");
  if (BAD_EN.test(low) || BAD_RU.test(low) || BAD_EN.test(norm) || BAD_RU.test(norm)) return true;
  // catches "f u c k" / "f.u.c.k": runs of single letters are joined
  let run = "";
  for (const w of norm.split(/[\s._\-*]+/).concat([""])) {
    if (w.length === 1 && /\p{L}/u.test(w)) run += w;
    else { if (run.length >= 3 && (BAD_EN.test(run) || BAD_RU.test(run))) return true; run = ""; }
  }
  return false;
}

function commentProblem(raw) {
  const t = String(raw || "").trim();
  if (!t) return "";
  if (isOffensive(t)) return "offensive";
  if (t.length < 15 || t.length > 1000 || t.split(/\s+/).length < 3) return "length";
  if (/(https?:\/\/|www\.|[\w.-]+@[\w.-]+\.\w+|t\.me\/)/i.test(t)) return "link";
  if (/(.)\1{4,}/.test(t)) return "gibberish";
  const words = t.split(/\s+/);
  if (words.some(w => w.length > 25)) return "gibberish";
  const letters = (t.match(/\p{L}/gu) || []).length;
  if (letters / t.replace(/\s/g, "").length < 0.7) return "gibberish";
  const lw = words.map(w => w.toLowerCase().replace(/[^\p{L}]/gu, "")).filter(w => w.length >= 5);
  const mash = lw.filter(w => ((w.match(/[aeiouyаеёиоуыэюяәіөүұ]/gi) || []).length / w.length) < 0.15);
  if (lw.length && mash.length / lw.length > 0.4) return "gibberish";
  if (words.length >= 6 && new Set(words.map(w => w.toLowerCase())).size / words.length < 0.5) return "repeated";
  return "";
}

/* ---------- Helpers ---------- */

// Stops Google Sheets from running text like "=IMPORTXML(...)" as a formula.
function safeCell(v) {
  return (typeof v === "string" && /^[=+\-@]/.test(v)) ? "'" + v : v;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function isLikert_(v) {
  return typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 5;
}

// Trust in institutions: Q1, Q2, Q4 and reversed Q3. Civic engagement: Q10, Q11.
function trustIndex_(r) { return (r.Q1 + r.Q2 + (6 - r.Q3) + r.Q4) / 4; }
function engagementIndex_(r) { return (r.Q10 + r.Q11) / 2; }
function binOf_(v) { return Math.min(BINS - 1, Math.floor((v - 1) / 0.25)); }

/* ---------- POST: save one response ---------- */

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const data = JSON.parse(e.postData.contents);
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
    if (sheet.getLastRow() === 0) sheet.appendRow(HEADERS);

    // Likert answers must be whole numbers 1-5, demographics must be known options.
    Q_IDS.forEach(q => { data[q] = isLikert_(data[q]) ? data[q] : ""; });
    Object.keys(ALLOWED).forEach(k => { if (ALLOWED[k].indexOf(data[k]) < 0) data[k] = ""; });

    // A bad comment never blocks the rest of the answers: it is dropped and flagged.
    const problem = commentProblem(data.comment);
    if (problem) data.comment = "";
    data.comment_flag = problem;

    const row = HEADERS.map(h => {
      if (h === "timestamp") return new Date();
      const v = data[h];
      return v === undefined ? "" : safeCell(v);
    });
    sheet.appendRow(row);
    return json_({ ok: true });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

/* ---------- GET: anonymous aggregates ---------- */

function doGet() {
  try {
    return json_(aggregate_());
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  }
}

function aggregate_() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
  const last = sheet.getLastRow();
  if (last < 2) return { ok: true, n: 0, ready: false, minN: MIN_N };

  const header = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const rows = sheet.getRange(2, 1, last - 1, header.length).getValues();
  const col = {};
  Q_IDS.forEach(q => { col[q] = header.indexOf(q); });

  // Only complete responses count.
  const people = [];
  rows.forEach(row => {
    const r = {};
    let complete = true;
    Q_IDS.forEach(q => {
      const v = Number(row[col[q]]);
      if (col[q] < 0 || !isLikert_(v)) complete = false;
      r[q] = v;
    });
    if (complete) people.push(r);
  });

  const n = people.length;
  if (n < MIN_N) return { ok: true, n: n, ready: false, minN: MIN_N };

  const items = {};
  Q_IDS.forEach(q => { items[q] = [0, 0, 0, 0, 0]; });
  const trustBins = new Array(BINS).fill(0);
  const engBins = new Array(BINS).fill(0);
  let trustSum = 0, engSum = 0;
  people.forEach(r => {
    Q_IDS.forEach(q => { items[q][r[q] - 1]++; });
    const t = trustIndex_(r), g = engagementIndex_(r);
    trustBins[binOf_(t)]++; engBins[binOf_(g)]++;
    trustSum += t; engSum += g;
  });
  const round2 = x => Math.round(x * 100) / 100;
  return {
    ok: true, n: n, ready: true, minN: MIN_N,
    trust: { mean: round2(trustSum / n), bins: trustBins },
    engagement: { mean: round2(engSum / n), bins: engBins },
    items: items
  };
}
