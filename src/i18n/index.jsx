import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import en from "./en.js";
import ru from "./ru.js";
import kk from "./kk.js";

const DICTS = { en, ru, kk };
const Ctx = createContext(null);

function detect() {
  try {
    const saved = localStorage.getItem("lang");
    if (saved && DICTS[saved]) return saved;
  } catch {
    /* storage can be blocked */
  }
  const n = (navigator.language || "en").toLowerCase();
  if (n.startsWith("ru")) return "ru";
  if (n.startsWith("kk")) return "kk";
  return "en";
}

function lookup(dict, path) {
  return path.split(".").reduce((o, k) => (o == null ? o : o[k]), dict);
}

export function I18nProvider({ children }) {
  const [lang, setLangState] = useState(detect);

  useEffect(() => {
    document.documentElement.lang = lang === "kk" ? "kk" : lang;
  }, [lang]);

  const setLang = useCallback((l) => {
    setLangState(l);
    try {
      localStorage.setItem("lang", l);
    } catch {
      /* the language still changes for this visit */
    }
  }, []);

  // t("results.lower", { p: 40 }). Falls back to English, then to the key itself.
  const t = useCallback(
    (path, vars) => {
      let v = lookup(DICTS[lang], path);
      if (v == null) v = lookup(DICTS.en, path);
      if (v == null) return path;
      if (typeof v === "string" && vars) return v.replace(/\{(\w+)\}/g, (_, k) => (vars[k] != null ? vars[k] : `{${k}}`));
      return v;
    },
    [lang]
  );

  const value = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useI18n = () => useContext(Ctx);
