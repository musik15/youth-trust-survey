import LangSwitch from "../components/LangSwitch.jsx";
import ScrambleText from "../components/ScrambleText.jsx";
import ThemeToggle from "../components/ThemeToggle.jsx";
import { GITHUB, PROJECTS } from "../data/portfolio.js";
import { useI18n } from "../i18n/index.jsx";
import { useReducedMotion } from "../lib/hooks.js";

const Arrow = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);

// The home page: who I am, what I built, and a way to try the survey platform.
// Survey links (#/s/<code>) open the survey directly, so this page is only the front door.
export default function Landing() {
  const { t } = useI18n();
  const reduced = useReducedMotion();
  const toProjects = () => {
    const el = document.getElementById("projects");
    if (el) el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
  };

  return (
    <>
      <div className="top">
        <a className="top-link" href="#/my">{t("plat.nav.make")}</a>
        <LangSwitch />
        <ThemeToggle />
      </div>

      <main className="land">
        <section className="land-hero">
          <p className="eyebrow">{t("land.role")}</p>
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
            <button type="button" className="p-btn big" onClick={toProjects}>
              {t("land.seeProjects")}
            </button>
          </div>
        </section>

        <section className="land-section" id="projects" aria-labelledby="projects-title">
          <h2 id="projects-title" className="land-h2">{t("land.projects")}</h2>
          <div className="land-grid">
            {PROJECTS.map((p, i) => (
              <article key={p.id} className={p.featured ? "land-card featured" : "land-card"} style={{ "--i": i }}>
                <div className="land-card-top">
                  <span className={`land-tag ${p.status}`}>{t(`land.status.${p.status}`)}</span>
                </div>
                <h3>{t(`land.p.${p.id}.name`)}</h3>
                <p>{t(`land.p.${p.id}.text`)}</p>
                {p.stack.length > 0 && (
                  <ul className="land-stack" aria-label={t("land.stack")}>
                    {p.stack.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ul>
                )}
                {p.links.length > 0 && (
                  <div className="land-links">
                    {p.links.map((l) => (
                      <a
                        key={l.key}
                        className={l.primary ? "p-btn primary" : "p-btn"}
                        href={l.href}
                        {...(l.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                      >
                        {t(`land.link.${l.key}`)}
                      </a>
                    ))}
                  </div>
                )}
              </article>
            ))}
          </div>
        </section>

        <section className="land-band">
          <h2>{t("land.bandTitle")}</h2>
          <p>{t("land.bandText")}</p>
          <a className="cta round" href="#/my">
            {t("land.cta")} <Arrow />
          </a>
        </section>

        <footer className="land-foot">
          <span>© 2026 Musik</span>
          <a href={GITHUB} target="_blank" rel="noopener noreferrer">GitHub</a>
        </footer>
      </main>
    </>
  );
}
