// Filter for the optional open-ended comment.
// The same rules run on the server (server/Code.gs), because browser checks can be bypassed.

const BAD_EN = /(?<![\p{L}])(?:mother|bull|dip|horse)?(?:f+u+c+k|sh+i+t|b+i+t+c+h|c+u+n+t|nigg|wh+o+r+e|sl+u+t|fagg)|(?<![\p{L}])(?:ass|asshole|arse|dick|cock|prick|retard|retarded)(?![\p{L}])/u;
const BAD_RU = /(?<![\p{L}])(?:(?:за|на|по|вы|от|до|раз|под|при|про|об)?(?:пизд|хуй|хуе|хуя|хуи|ебан|ебал|ебат|ебл|ебу|ебн|говн|дерьм|мудак|мудил|пидор|пидар|шлюх|залуп|долбоеб|гандон|бляд|блят)|(?:сука|суки|суку|сукой|хер|пох|нахер|похер)(?![\p{L}]))/u;
const VOWELS = /[aeiouyаеёиоуыэюяәіөүұ]/gi; // includes Kazakh vowels

// Word-boundary matching, so normal words like "требуют" or "не будет" are not flagged.
export function isOffensive(t) {
  const low = t.toLowerCase().replace(/ё/g, "е").replace(/(\p{L})\1{2,}/gu, "$1$1");
  const norm = low.replace(/1/g, "i").replace(/0/g, "o").replace(/3/g, "e").replace(/\$/g, "s").replace(/@/g, "a");
  if (BAD_EN.test(low) || BAD_RU.test(low) || BAD_EN.test(norm) || BAD_RU.test(norm)) return true;
  // Catches "f u c k" and "f.u.c.k": runs of single letters are joined before checking.
  let run = "";
  for (const w of norm.split(/[\s._\-*]+/).concat([""])) {
    if (w.length === 1 && /\p{L}/u.test(w)) run += w;
    else {
      if (run.length >= 3 && (BAD_EN.test(run) || BAD_RU.test(run))) return true;
      run = "";
    }
  }
  return false;
}

// Returns an error code (see "errors" in src/i18n/*.js), or null if the text is fine.
// Empty text is allowed (the field is optional).
export function checkComment(raw) {
  const t = (raw || "").trim();
  if (!t) return null;
  if (isOffensive(t)) return "offensive";
  if (t.length < 15) return "short";
  if (/(https?:\/\/|www\.|[\w.-]+@[\w.-]+\.\w+|t\.me\/|\.(com|ru|kz|net|org)\b)/i.test(t)) return "link";
  const words = t.split(/\s+/);
  if (words.length < 3) return "words";
  if (/(.)\1{4,}/.test(t)) return "random";
  const letters = (t.match(/\p{L}/gu) || []).length;
  if (letters / t.replace(/\s/g, "").length < 0.7) return "symbols";
  if (words.some((w) => w.length > 25)) return "long";
  const lw = words.map((w) => w.toLowerCase().replace(/[^\p{L}]/gu, "")).filter((w) => w.length >= 5);
  const mash = lw.filter((w) => (w.match(VOWELS) || []).length / w.length < 0.15);
  if (lw.length && mash.length / lw.length > 0.4) return "random";
  if (words.length >= 6 && new Set(words.map((w) => w.toLowerCase())).size / words.length < 0.5) return "repeat";
  return null;
}
