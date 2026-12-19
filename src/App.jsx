import { useEffect, useMemo, useRef, useState } from "react";
import { DEMOGRAPHICS, SECTIONS } from "./data/survey.js";
import { useI18n } from "./i18n/index.jsx";
import { IS_DEMO, fetchAggregate, submitSurvey } from "./lib/api.js";
import { checkComment } from "./lib/commentFilter.js";
import { shuffle } from "./lib/hooks.js";
import { computeScores, percentLower } from "./lib/scores.js";
import { makeShareCard } from "./lib/shareCard.js";
import ChoiceList from "./components/ChoiceList.jsx";
import Deck from "./components/Deck.jsx";
import LangSwitch from "./components/LangSwitch.jsx";
import LikertScale from "./components/LikertScale.jsx";
import Results, { formatScore } from "./components/Results.jsx";
import ScrambleText from "./components/ScrambleText.jsx";
import ThemeToggle, { currentTheme } from "./components/ThemeToggle.jsx";
import Typewriter from "./components/Typewriter.jsx";

const MAX_COMMENT = 1000;

// intro -> 11 statements (shuffled inside each section) -> 5 demographic questions -> comment -> results
function buildSteps() {
  const steps = [{ type: "intro" }];
  SECTIONS.forEach((s) => shuffle(s.questions).forEach((id) => steps.push({ type: "likert", id, section: s.id })));
  DEMOGRAPHICS.forEach((d) => steps.push({ type: "choice", id: d.id, options: d.options }));
  steps.push({ type: "comment" }, { type: "results" });
  return steps;
}

const Arrow = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export default function App() {
  const { t, lang } = useI18n();
  useEffect(() => {
    const before = document.title;
    document.title = "Young People and Public Life: Survey";
    return () => { document.title = before; };
  }, []);
  const steps = useMemo(buildSteps, []);
  const total = steps.length - 2; // questions only: without intro and results
  const [i, setI] = useState(0);
  const [answers, setAnswers] = useState({});
  const [comment, setComment] = useState("");
  const [error, setError] = useState(""); // an error code from src/i18n "errors", or "send"
  const [sending, setSending] = useState(false);
  const [agg, setAgg] = useState(undefined); // undefined = loading, null = could not load
  const [liveCount, setLiveCount] = useState(0);
  const [sharing, setSharing] = useState(false);
  const [shareMsg, setShareMsg] = useState("");

  const step = steps[i];
  const timer = useRef(null);
  const seen = useRef(new Set());
  const focusRef = useRef(null);
  const revisit = useMemo(() => seen.current.has(i), [i]); // text types out only the first time a step is shown
  useEffect(() => {
    seen.current.add(i);
    focusRef.current?.focus({ preventScroll: true });
    return () => clearTimeout(timer.current);
  }, [i]);

  // Live counter on the first screen (only with a real endpoint, never with demo data).
  useEffect(() => {
    if (IS_DEMO) return;
    fetchAggregate().then((a) => a?.n > 0 && setLiveCount(a.n));
  }, []);

  const choose = (id, value) => {
    setAnswers((a) => ({ ...a, [id]: value }));
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setI((cur) => (cur === i ? cur + 1 : cur)), 380);
  };

  // Keys 1-5 answer the current statement.
  useEffect(() => {
    if (step.type !== "likert") return;
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^[1-5]$/.test(e.key)) choose(step.id, Number(e.key));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i]);

  const back = () => {
    clearTimeout(timer.current);
    setError("");
    setI((c) => Math.max(0, c - 1));
  };

  const submit = async () => {
    const problem = checkComment(comment);
    if (problem) return setError(problem);
    setError("");
    setSending(true);
    const payload = {
      submitted_at_client: new Date().toISOString(),
      question_order: steps.filter((s) => s.type === "likert").map((s) => s.id).join(" "),
      comment: comment.trim(),
      lang,
    };
    SECTIONS.forEach((s) => s.questions.forEach((id) => (payload[id] = Number(answers[id]))));
    DEMOGRAPHICS.forEach((d) => (payload[d.id] = answers[d.id]));
    try {
      await submitSurvey(payload);
      setAgg(undefined);
      setI(steps.length - 1);
      fetchAggregate().then(setAgg);
    } catch {
      setError("send");
    } finally {
      setSending(false);
    }
  };

  const scores = step.type === "results" ? computeScores(answers) : null;
  const share = async () => {
    setSharing(true);
    setShareMsg("");
    try {
      const ready = !!agg?.ready;
      const pT = ready ? percentLower(scores.trust, agg.trust.bins) : null;
      const pE = ready ? percentLower(scores.engagement, agg.engagement.bins) : null;
      const blob = await makeShareCard({
        dark: currentTheme() === "dark",
        title: t("results.card.title"),
        cta: t("results.card.cta"),
        host: window.location.host,
        numberFormat: (n) => formatScore(n, lang),
        blocks: [
          { label: t("results.trust.title"), score: scores.trust, outOf: t("results.outOf"), note: pT != null ? t("results.lower", { p: pT }) : "" },
          { label: t("results.engagement.title"), score: scores.engagement, outOf: t("results.outOf"), note: pE != null ? t("results.lower", { p: pE }) : "" },
        ],
      });
      const file = new File([blob], "my-results.png", { type: "image/png" });
      const url = window.location.origin + window.location.pathname + "#/youth-trust";
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text: `${t("results.shareText", { trust: formatScore(scores.trust, lang) })} ${url}` });
      } else {
        download(blob, "my-results.png");
        setShareMsg(t("results.shareSaved"));
      }
    } catch (e) {
      if (e?.name !== "AbortError") setShareMsg(String(e?.message || e));
    } finally {
      setSharing(false);
    }
  };

  const remaining = Math.max(0, steps.length - 2 - i);
  const layers = Math.min(2, remaining);
  const pct = step.type === "results" ? 100 : Math.round((i / (total + 1)) * 100);
  const lines =
    step.type === "intro" ? t("intro.lines")
    : step.type === "likert" ? t(`sections.${step.section}`)
    : step.type === "choice" ? t("demo.lines")
    : step.type === "comment" ? t("comment.lines")
    : t("results.lines");
  const headKey = `${lang}|${lines.join("|")}`;
  const small = step.type !== "intro";
  const heading = step.type === "intro" || step.type === "results";

  let tab;
  if (step.type === "intro") {
    tab = (
      <button type="button" className="deck-tab cta" onClick={() => setI(1)}>
        {t("intro.start")} <Arrow />
      </button>
    );
  } else if (step.type === "results") {
    tab = <div className="deck-tab">{IS_DEMO ? t("results.tabDemo") : agg?.n ? t("results.tab", { n: agg.n }) : t("results.done")}</div>;
  } else {
    tab = <div className="deck-tab">{t("step.tab", { i, n: total })}</div>;
  }

  return (
    <>
      <div className="progress" role="progressbar" aria-label={t("step.progress")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        <div style={{ width: `${pct}%` }} />
      </div>
      <div className="top">
        <a className="top-link" href="#/">{t("plat.nav.home")}</a>
        <a className="top-link" href="#/my">{t("plat.nav.make")}</a>
        <LangSwitch />
        <ThemeToggle />
      </div>

      <main className="stage">
        <h1 className={small ? "head sm" : "head"} ref={heading ? focusRef : null} tabIndex={-1}>
          <span className="line l1">
            <ScrambleText key={`a-${headKey}`} text={lines[0]} perChar={small ? 45 : 60} />
          </span>
          <span className="line l2">
            <ScrambleText key={`b-${headKey}`} text={lines[1]} delay={small ? 150 : 350} perChar={small ? 45 : 60} />
          </span>
        </h1>

        <Deck tab={tab} layers={layers} key={heading ? step.type : "q"}>
          {step.type === "intro" && (
            <>
              <div className="pill info">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 7v5l3 2" />
                </svg>
                {t("intro.pill", { n: total })}
              </div>
              <p className="lead">
                <Typewriter speed={22} keepCursor text={t("intro.text")} />
              </p>
            </>
          )}

          {step.type === "likert" && (
            <div key={step.id}>
              <h2 className="q" tabIndex={-1} ref={focusRef}>
                <Typewriter text={t(`q.${step.id}`)} speed={9} instant={revisit} />
              </h2>
              <LikertScale value={answers[step.id]} onChange={(n) => choose(step.id, n)} />
            </div>
          )}

          {step.type === "choice" && (
            <div key={step.id}>
              <h2 className="q" tabIndex={-1} ref={focusRef}>
                <Typewriter text={t(`demo.${step.id}.title`)} speed={14} instant={revisit} />
              </h2>
              <ChoiceList id={step.id} label={t(`demo.${step.id}.title`)} options={step.options} value={answers[step.id]} onChange={(o) => choose(step.id, o)} />
            </div>
          )}

          {step.type === "comment" && (
            <div>
              <h2 className="q" tabIndex={-1} ref={focusRef}>
                <Typewriter text={t("comment.prompt")} speed={9} instant={revisit} />
              </h2>
              <div className="note">
                <label htmlFor="comment" className="sr-only">{t("comment.label")}</label>
                <textarea
                  id="comment"
                  value={comment}
                  maxLength={MAX_COMMENT}
                  placeholder={t("comment.placeholder")}
                  onChange={(e) => {
                    setComment(e.target.value);
                    setError("");
                  }}
                  aria-invalid={!!error}
                  aria-describedby={error ? "form-error" : undefined}
                />
              </div>
              <div className="count" aria-hidden="true">{comment.length}/{MAX_COMMENT}</div>
            </div>
          )}

          {step.type === "results" && (
            <>
              <p className="thanks">{t("results.thanks")}</p>
              <Results answers={answers} agg={agg} loading={agg === undefined} />
            </>
          )}
        </Deck>

        <div className="below">
          {step.type === "intro" && liveCount > 0 && <p className="hint">{t("intro.count", { n: liveCount })}</p>}

          {step.type === "comment" && (
            <button type="button" className="cta round" onClick={submit} disabled={sending}>
              {sending ? t("comment.sending") : comment.trim() ? t("comment.submit") : t("comment.submitEmpty")} {!sending && <Arrow />}
            </button>
          )}

          {step.type === "results" && (
            <>
              <button type="button" className="cta round" onClick={share} disabled={sharing}>
                {sharing ? t("results.sharing") : t("results.share")} {!sharing && <Arrow />}
              </button>
              <p className="hint">{t("results.shareNote")}</p>
              {shareMsg && <p className="hint" role="status">{shareMsg}</p>}
              {IS_DEMO && <p className="hint">{t("results.demoNote")}</p>}
            </>
          )}

          {error && (
            <p className="err" role="alert" id="form-error">
              {error === "send" ? t("comment.sendError") : t(`errors.${error}`)}
            </p>
          )}
          {step.type === "likert" && <p className="hint">{t("step.tip")}</p>}
          {i > 0 && step.type !== "results" && (
            <button type="button" className="link-btn" onClick={back}>
              {t("step.back")}
            </button>
          )}
        </div>
      </main>
    </>
  );
}
