import { useState } from "react";
import PlatShell, { errorText, useRequireSession } from "../components/PlatShell.jsx";
import ResultsView from "../components/ResultsView.jsx";
import { useI18n } from "../i18n/index.jsx";
import { downloadText, fileSafe, surveyToCsv } from "../lib/csv.js";
import { copyText, useLoad } from "../lib/hooks.js";
import { api } from "../lib/platform.js";
import { navigate, resultsLink, surveyLink } from "../lib/router.js";

function CopyField({ value }) {
  const { t } = useI18n();
  const [done, setDone] = useState(false);
  return (
    <div className="copy-row">
      <input readOnly value={value} onFocus={(e) => e.target.select()} aria-label={value} />
      <button
        type="button"
        className="p-btn"
        onClick={async () => {
          if (await copyText(value)) {
            setDone(true);
            setTimeout(() => setDone(false), 1800);
          }
        }}
      >
        {done ? t("plat.manage.copied") : t("plat.manage.copy")}
      </button>
    </div>
  );
}

export default function Manage({ id }) {
  const { t } = useI18n();
  const session = useRequireSession();
  const { data: base, error, loading, reload } = useLoad(() => (session ? api.getMine(id) : Promise.resolve(null)), [id, session && session.user.id]);
  const [patch, setPatch] = useState({}); // what the server just confirmed, shown at once while the page reloads
  const s = base ? { ...base, ...patch } : base;
  const res = useLoad(() => (s && s.responses > 0 ? api.results(s.slug) : Promise.resolve(null)), [s && s.slug, s && s.responses]);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");

  const run = async (fn) => {
    setBusy(true);
    setActionError("");
    try {
      await fn();
    } catch (e) {
      setActionError(errorText(t, e));
    } finally {
      setBusy(false);
    }
  };
  const setStatus = (status) => run(async () => {
    await api.settings(s.id, status, s.public_results);
    setPatch((p) => ({ ...p, status }));
    reload();
  });
  const setPublic = (value) => run(async () => {
    const before = s.public_results;
    setPatch((p) => ({ ...p, public_results: value })); // show the change at once, undo it if the server refuses
    try {
      await api.settings(s.id, s.status, value);
    } catch (e) {
      setPatch((p) => ({ ...p, public_results: before }));
      throw e;
    }
    reload();
  });
  const download = () => run(async () => {
    const exp = await api.exportSurvey(s.slug);
    downloadText(`${fileSafe(s.title)}.csv`, surveyToCsv(exp));
  });
  const remove = () => {
    if (!window.confirm(t("plat.manage.deleteAsk"))) return;
    run(async () => {
      await api.remove(s.id);
      navigate("/my");
    });
  };

  return (
    <PlatShell>
      <a className="p-link back" href="#/my">← {t("plat.manage.back")}</a>
      {loading && !s && <p className="muted">{t("plat.dash.loading")}</p>}
      {error && <p className="err" role="alert">{errorText(t, error)}</p>}
      {s && (
        <>
          <div className="p-head">
            <div>
              <h1>{s.title}</h1>
              <div className="s-meta">
                <span className={`status ${s.status}`}>{t(`plat.status.${s.status}`)}</span>
                <span className="muted">{t("plat.manage.answers", { n: s.responses })}</span>
              </div>
            </div>
            <a className="p-btn" href={`#/my/${s.id}/edit`}>{t("plat.manage.edit")}</a>
          </div>
          {s.description && <p className="muted">{s.description}</p>}

          <section className="p-card">
            <h2 className="p-sub tight">{t("plat.manage.share")}</h2>
            {s.status === "open" ? (
              <>
                <CopyField value={surveyLink(s.slug)} />
                <p className="muted small">{t("plat.manage.shareHelp")}</p>
              </>
            ) : (
              <p className="muted">{t("plat.manage.notOpen")}</p>
            )}
            <div className="p-actions">
              {s.status === "draft" && <button type="button" className="p-btn primary" disabled={busy} onClick={() => setStatus("open")}>{t("plat.manage.publish")}</button>}
              {s.status === "open" && <button type="button" className="p-btn" disabled={busy} onClick={() => setStatus("closed")}>{t("plat.manage.close")}</button>}
              {s.status === "closed" && <button type="button" className="p-btn primary" disabled={busy} onClick={() => setStatus("open")}>{t("plat.manage.reopen")}</button>}
              {s.status !== "draft" && <button type="button" className="p-link" disabled={busy} onClick={() => setStatus("draft")}>{t("plat.manage.toDraft")}</button>}
            </div>
          </section>

          <section className="p-card">
            <label className="p-check big">
              <input type="checkbox" checked={s.public_results} disabled={busy} onChange={(e) => setPublic(e.target.checked)} />
              <span>{t("plat.manage.publicResults")}</span>
            </label>
            <p className="muted small">{t("plat.manage.publicHelp")}</p>
            {s.public_results && s.status !== "draft" && (
              <>
                <h3 className="p-sub tight small">{t("plat.manage.publicLink")}</h3>
                <CopyField value={resultsLink(s.slug)} />
              </>
            )}
          </section>

          {actionError && <p className="err" role="alert">{actionError}</p>}

          <div className="p-head slim">
            <h2 className="p-sub">{t("plat.results.title")}</h2>
            {s.responses > 0 && <button type="button" className="p-btn" disabled={busy} onClick={download}>{t("plat.manage.download")}</button>}
          </div>
          {s.responses === 0 && <div className="p-card"><p className="muted">{t("plat.manage.noAnswers")}</p></div>}
          {res.data && <ResultsView data={res.data} />}
          {res.error && <p className="err" role="alert">{errorText(t, res.error)}</p>}

          <div className="p-actions end">
            <button type="button" className="p-link danger" disabled={busy} onClick={remove}>{t("plat.manage.delete")}</button>
          </div>
        </>
      )}
    </PlatShell>
  );
}
