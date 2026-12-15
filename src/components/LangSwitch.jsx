import { LANGS } from "../data/survey.js";
import { useI18n } from "../i18n/index.jsx";

export default function LangSwitch() {
  const { lang, setLang, t } = useI18n();
  return (
    <div className="lang" role="group" aria-label={t("langLabel")}>
      {LANGS.map((l) => (
        <button key={l.id} type="button" className={l.id === lang ? "on" : ""} aria-pressed={l.id === lang} lang={l.id} title={l.name} onClick={() => setLang(l.id)}>
          {l.short}
        </button>
      ))}
    </div>
  );
}
