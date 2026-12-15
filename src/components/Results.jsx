import { useI18n } from "../i18n/index.jsx";
import { BINS, VALUE_ITEMS, binOf, computeScores, groupOf, groupShares, percentLower } from "../lib/scores.js";

const LOCALES = { en: "en-US", ru: "ru-RU", kk: "kk-KZ" };
export const formatScore = (n, lang) =>
  n.toLocaleString(LOCALES[lang] || "en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

function Histogram({ bins, mark }) {
  const max = Math.max(...bins, 1);
  const bw = 100 / BINS;
  return (
    <svg className="hist" viewBox="0 0 100 34" preserveAspectRatio="none" aria-hidden="true">
      {bins.map((c, i) => {
        const h = Math.max(1.5, (c / max) * 32);
        return <rect key={i} x={i * bw + 0.35} y={34 - h} width={bw - 0.7} height={h} rx="0.8" className={i === mark ? "bar on" : "bar"} />;
      })}
    </svg>
  );
}

function ScorePanel({ title, desc, score, bins, lang, t }) {
  const p = bins ? percentLower(score, bins) : null;
  return (
    <section className="panel">
      <h3>{title}</h3>
      <p className="score">
        <span className="num">{formatScore(score, lang)}</span>
        <span className="of">{t("results.outOf")}</span>
      </p>
      {bins && <Histogram bins={bins} mark={binOf(score)} />}
      {p != null && <p className="cmp">{t("results.lower", { p })}</p>}
      <p className="desc">{desc}</p>
    </section>
  );
}

function ValueRow({ q, answer, counts, t }) {
  const label = t(`scale.${answer - 1}`);
  const mine = groupOf(answer);
  const shares = counts ? groupShares(counts) : null;
  return (
    <li className="vrow">
      <p className="vs">{t(`q.${q}`)}</p>
      {shares && (
        <div className="sbar" aria-hidden="true">
          {shares.map((s, i) => (
            <span key={i} className={`g g${i}${i === mine ? " mine" : ""}`} style={{ flex: s }}>
              {s >= 12 ? `${s}%` : ""}
            </span>
          ))}
        </div>
      )}
      <p className="you">{t("results.you", { label })}</p>
    </li>
  );
}

export default function Results({ answers, agg, loading }) {
  const { t, lang } = useI18n();
  const scores = computeScores(answers);
  const ready = !!agg?.ready;

  return (
    <div className="results" aria-busy={loading}>
      <div className="panels">
        <ScorePanel title={t("results.trust.title")} desc={t("results.trust.desc")} score={scores.trust} bins={ready ? agg.trust.bins : null} lang={lang} t={t} />
        <ScorePanel
          title={t("results.engagement.title")}
          desc={t("results.engagement.desc")}
          score={scores.engagement}
          bins={ready ? agg.engagement.bins : null}
          lang={lang}
          t={t}
        />
      </div>

      {!loading && !ready && (
        <section className="panel slim">
          <p className="desc" style={{ margin: 0 }}>
            {agg ? t("results.notReady", { min: agg.minN, n: agg.n }) : t("results.noData")}
          </p>
        </section>
      )}

      <section className="panel">
        <h3>{t("results.valuesTitle")}</h3>
        {ready && (
          <>
            <p className="desc" style={{ marginTop: 0 }}>{t("results.valuesNote")}</p>
            <ul className="legend" aria-hidden="true">
              {[0, 1, 2].map((i) => (
                <li key={i}>
                  <i className={`g${i}`} />
                  {t(`results.groups.${i}`)}
                </li>
              ))}
            </ul>
          </>
        )}
        <ul className="vlist">
          {VALUE_ITEMS.map((q) => (
            <ValueRow key={q} q={q} answer={answers[q]} counts={ready ? agg.items[q] : null} t={t} />
          ))}
        </ul>
      </section>
    </div>
  );
}
