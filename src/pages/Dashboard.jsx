import { useState } from "react";
import PlatShell, { errorText, useRequireSession } from "../components/PlatShell.jsx";
import { useI18n } from "../i18n/index.jsx";
import { copyText, useLoad } from "../lib/hooks.js";
import { api } from "../lib/platform.js";
import { surveyLink } from "../lib/router.js";

export default function Dashboard() {
  const { t } = useI18n();
  const session = useRequireSession();
  const { data, error, loading } = useLoad(() => (session ? api.mySurveys() : Promise.resolve(null)), [session && session.user.id]);
  const [copied, setCopied] = useState("");

  const copy = async (s) => {
    if (await copyText(surveyLink(s.slug))) {
      setCopied(s.id);
      setTimeout(() => setCopied(""), 1800);
    }
  };

  return (
    <PlatShell>
      <div className="p-head">
        <h1>{t("plat.dash.title")}</h1>
        <a className="p-btn primary" href="#/my/new">
          + {t("plat.dash.new")}
        </a>
      </div>
      {loading && <p className="muted">{t("plat.dash.loading")}</p>}
      {error && <p className="err" role="alert">{errorText(t, error)}</p>}
      {data && data.length === 0 && <div className="p-card"><p className="muted">{t("plat.dash.empty")}</p></div>}
      {data && data.length > 0 && (
        <ul className="survey-list">
          {data.map((s) => (
            <li className="p-card row" key={s.id}>
              <div className="grow">
                <a className="s-title" href={`#/my/${s.id}`}>{s.title}</a>
                <div className="s-meta">
                  <span className={`status ${s.status}`}>{t(`plat.status.${s.status}`)}</span>
                  <span className="muted">{t("plat.dash.responses", { n: s.responses })}</span>
                </div>
              </div>
              {s.status === "open" && (
                <button type="button" className="p-btn" onClick={() => copy(s)}>
                  {copied === s.id ? t("plat.dash.copied") : t("plat.dash.copy")}
                </button>
              )}
              <a className="p-btn" href={`#/my/${s.id}`}>{t("plat.dash.open")}</a>
            </li>
          ))}
        </ul>
      )}
    </PlatShell>
  );
}
