import { useEffect, useRef, useState } from "react";
import Deck from "../components/Deck.jsx";
import LangSwitch from "../components/LangSwitch.jsx";
import LikertScale from "../components/LikertScale.jsx";
import PlatShell, { errorText } from "../components/PlatShell.jsx";
import ScrambleText from "../components/ScrambleText.jsx";
import ThemeToggle from "../components/ThemeToggle.jsx";
import Typewriter from "../components/Typewriter.jsx";
import { useI18n } from "../i18n/index.jsx";
import { useLoad } from "../lib/hooks.js";
import { api } from "../lib/platform.js";

const Arrow = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);

const isAnswered = (q, v) => (q.type === "multi" ? Array.isArray(v) && v.length > 0 : v != null);

// What a visitor sees: the survey title, one question per screen in the same gradient card, a thank-you page.
export default function Take({ slug }) {
  const { t } = useI18n();
  const { data: survey, error, loading } = useLoad(() => api.getPublic(slug), [slug]);
  const [i, setI] = useState(0); // 0 = intro, 1..n = questions, n + 1 = thank-you
  const [answers, setAnswers] = useState({});
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState("");
  const timer = useRef(0);
  const focusRef = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (focusRef.current && i > 0) focusRef.current.focus({ preventScroll: true });
  }, [i]);

  if (loading) return <PlatShell><p className="muted">{t("plat.take.loading")}</p></PlatShell>;
  if (error || !survey) {
    return (
      <PlatShell>
        <div className="p-card" role="alert">
          <p className="err">{error && error.code === "not_found" ? t("plat.take.notFound") : errorText(t, error)}</p>
          <a className="p-link" href="#/my">{t("plat.take.makeOwn")}</a>
        </div>
      </PlatShell>
    );
  }
  if (survey.status === "closed") {
    return (
      <PlatShell>
        <div className="p-card">
          <h1>{survey.title}</h1>
          <p className="muted">{t("plat.take.closed")}</p>
          <div className="p-actions">
            {survey.public_results && <a className="p-btn" href={`#/s/${slug}/results`}>{t("plat.take.seeResults")}</a>}
            <a className="p-btn primary" href="#/my">{t("plat.take.makeOwn")}</a>
          </div>
        </div>
      </PlatShell>
    );
  }

  const qs = survey.questions;
  const n = qs.length;
  const q = i >= 1 && i <= n ? qs[i - 1] : null;
  const last = i === n;
  const done = i > n;

  const go = (to) => {
    clearTimeout(timer.current);
    setErr("");
    setI(to);
  };
  const set = (question, value) => setAnswers((a) => ({ ...a, [question.id]: value }));
  const choose = (question, value) => {
    set(question, value);
    if (i < n) {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setI((c) => c + 1), 380);
    }
  };
  const toggle = (question, option) => {
    const cur = Array.isArray(answers[question.id]) ? answers[question.id] : [];
    set(question, cur.includes(option) ? cur.filter((o) => o !== option) : [...cur, option]);
  };
  const submit = async () => {
    setSending(true);
    setErr("");
    try {
      const payload = {};
      qs.forEach((x) => {
        if (isAnswered(x, answers[x.id])) payload[x.id] = answers[x.id];
      });
      await api.submit(slug, payload);
      setI(n + 1);
    } catch (e) {
      setErr(e.code === "network" ? t("plat.take.error") : errorText(t, e));
    } finally {
      setSending(false);
    }
  };

  const headText = done ? t("plat.take.thanks") : survey.title;
  const long = headText.length > 34;
  const pct = done ? 100 : Math.round((i / (n + 1)) * 100);
  const canNext = q && (!q.required || isAnswered(q, answers[q.id]));

  let tab;
  if (i === 0) {
    tab = (
      <button type="button" className="deck-tab cta" onClick={() => go(1)}>
        {t("plat.take.start")} <Arrow />
      </button>
    );
  } else if (done) {
    tab = <div className="deck-tab">{t("plat.take.thanks")}</div>;
  } else {
    tab = <div className="deck-tab">{t("plat.take.tab", { i, n })}</div>;
  }

  return (
    <>
      <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        <div style={{ width: `${pct}%` }} />
      </div>
      <div className="top">
        <LangSwitch />
        <ThemeToggle />
      </div>
      <main className="stage">
        <h1 className={long ? "head xs" : "head sm"} ref={i === 0 || done ? focusRef : null} tabIndex={-1}>
          <span className="line l1">
            <ScrambleText key={headText} text={headText} perChar={40} />
          </span>
        </h1>

        <Deck tab={tab} layers={Math.min(2, Math.max(0, n - i))} key={q ? "q" : i}>
          {i === 0 && (
            <>
              <div className="pill info">{t("plat.take.count", { n })}</div>
              {survey.description && <p className="lead plain">{survey.description}</p>}
              <p className="lead small-lead">{t("plat.take.anonymous")}</p>
            </>
          )}

          {q && (
            <div key={q.id}>
              <h2 className="q" tabIndex={-1} ref={focusRef}>
                <Typewriter text={q.text} speed={9} instant />
              </h2>
              {q.type === "scale" && <LikertScale value={answers[q.id]} onChange={(v) => choose(q, v)} />}
              {q.type === "single" && (
                <div className="choices" role="radiogroup" aria-label={q.text}>
                  {q.options.map((o) => (
                    <button key={o} type="button" role="radio" aria-checked={answers[q.id] === o} className={answers[q.id] === o ? "chip on" : "chip"} onClick={() => choose(q, o)}>
                      {o}
                    </button>
                  ))}
                </div>
              )}
              {q.type === "multi" && (
                <div className="choices" role="group" aria-label={q.text}>
                  {q.options.map((o) => {
                    const on = Array.isArray(answers[q.id]) && answers[q.id].includes(o);
                    return (
                      <button key={o} type="button" role="checkbox" aria-checked={on} className={on ? "chip on" : "chip"} onClick={() => toggle(q, o)}>
                        {o}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {done && (
            <>
              <p className="thanks">{t("plat.take.thanksText")}</p>
              <div className="done-actions">
                {survey.public_results && <a className="chip" href={`#/s/${slug}/results`}>{t("plat.take.seeResults")}</a>}
                <a className="chip on" href="#/my">{t("plat.take.makeOwn")}</a>
              </div>
            </>
          )}
        </Deck>

        <div className="below">
          {q && q.type === "single" && <p className="hint">{t("plat.take.pickOne")}</p>}
          {q && q.type === "multi" && <p className="hint">{t("plat.take.pickMany")}</p>}

          {q && !last && (q.type === "multi" || !q.required) && (
            <button type="button" className="cta round" disabled={!canNext} onClick={() => go(i + 1)}>
              {t("plat.take.next")} <Arrow />
            </button>
          )}
          {q && !last && !q.required && !isAnswered(q, answers[q.id]) && (
            <button type="button" className="link-btn" onClick={() => go(i + 1)}>{t("plat.take.skip")}</button>
          )}
          {q && last && (
            <button type="button" className="cta round" disabled={!canNext || sending} onClick={submit}>
              {sending ? t("plat.take.sending") : t("plat.take.submit")} {!sending && <Arrow />}
            </button>
          )}
          {err && <p className="err" role="alert">{err}</p>}
          {i > 0 && !done && (
            <button type="button" className="link-btn" onClick={() => go(i - 1)}>{t("plat.take.back")}</button>
          )}
        </div>
      </main>
    </>
  );
}
