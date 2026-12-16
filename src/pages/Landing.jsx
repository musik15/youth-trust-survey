import LangSwitch from "../components/LangSwitch.jsx";
import ScrambleText from "../components/ScrambleText.jsx";
import ThemeToggle from "../components/ThemeToggle.jsx";
import { GITHUB, REPO, STACK } from "../data/portfolio.js";
import { useI18n } from "../i18n/index.jsx";
import { useSession } from "../lib/auth.js";
import { useReducedMotion } from "../lib/hooks.js";

const Arrow = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);

const STEPS = ["build", "share", "watch"];
const POINTS = ["anon", "export", "public", "langs"];

// The home page of the survey platform. Survey links (#/s/<code>) open the survey directly,
// so this page is only the front door.
export default function Landing() {
  const { t } = useI18n();
  const reduced = useReducedMotion();
  const session = useSession();
  const toHow = () => {
    const el = document.getElementById("how");
    if (el) el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
  };

  return (
    <>
      <div className="top">
        {session ? (
          <a className="top-link" href="#/my">{t("plat.nav.my")}</a>
        ) : (
          <a className="top-link" href="#/login">{t("plat.nav.signIn")}</a>
        )}
        <LangSwitch />
        <ThemeToggle />
      </div>

      <main className="land">
        <section className="land-hero">
          <p className="eyebrow">{t("land.eyebrow")}</p>
          <h1 className="head land-head">
            <span className="line l1">
              <ScrambleText text={t("land.head1")} perChar={50} />
            </span>
            <span className="line l2">
              <ScrambleText text={t("land.head2")} delay={300} perChar={50} />
            </span>
          </h1>
          <p className="land-lead">{t("land.intro")}</p>
          <div className="land-cta">
            <a className="cta round" href="#/my">
              {t("land.cta")} <Arrow />
            </a>
            <button type="button" className="p-btn big" onClick={toHow}>
              {t("land.how")}
            </button>
          </div>
        </section>

        <section className="land-section" id="how" aria-labelledby="how-title">
          <h2 id="how-title" className="land-h2">{t("land.howTitle")}</h2>
          <ol className="land-steps">
            {STEPS.map((s, i) => (
              <li key={s} className="land-card" style={{ "--i": i }}>
                <span className="qn" aria-hidden="true">{i + 1}</span>
                <h3>{t(`land.steps.${s}.title`)}</h3>
                <p>{t(`land.steps.${s}.text`)}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="land-section" aria-labelledby="why-title">
          <h2 id="why-title" className="land-h2">{t("land.whyTitle")}</h2>
          <ul className="land-points">
            {POINTS.map((p) => (
              <li key={p}>
                <h3>{t(`land.points.${p}.title`)}</h3>
                <p>{t(`land.points.${p}.text`)}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="land-section" aria-labelledby="case-title">
          <article className="land-card featured">
            <span className="land-tag live">{t("land.case.tag")}</span>
            <h2 id="case-title" className="land-h3">{t("land.case.title")}</h2>
            <p>{t("land.case.text")}</p>
            <div className="land-links">
              <a className="p-btn primary" href="#/youth-trust">{t("land.case.cta")}</a>
            </div>
          </article>
        </section>

        <section className="land-band">
          <h2>{t("land.bandTitle")}</h2>
          <p>{t("land.bandText")}</p>
          <a className="cta round" href="#/my">
            {t("land.cta")} <Arrow />
          </a>
        </section>

        <section className="land-about" aria-labelledby="about-title">
          <h2 id="about-title" className="land-h3">{t("land.about.title")}</h2>
          <p>{t("land.about.text")}</p>
          <ul className="land-stack" aria-label={t("land.about.stack")}>
            {STACK.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
          <p className="land-also">
            <strong>TeamUp</strong> {t("land.about.teamup")}
          </p>
          <div className="land-links">
            <a className="p-btn" href={REPO} target="_blank" rel="noopener noreferrer">{t("land.about.code")}</a>
          </div>
        </section>

        <footer className="land-foot">
          <span>© 2026 Musik</span>
          <a href={GITHUB} target="_blank" rel="noopener noreferrer">GitHub</a>
        </footer>
      </main>
    </>
  );
}
