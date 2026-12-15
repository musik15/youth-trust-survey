import { useI18n } from "../i18n/index.jsx";

const fmt = (n, lang) => new Intl.NumberFormat(lang, { maximumFractionDigits: 2 }).format(n);

// One bar per answer option. A single colour: the bar length is the share of people who answered, the numbers are written next to it.
function Bars({ rows, total, lang }) {
  return (
    <ul className="bars">
      {rows.map((r) => {
        const pct = total ? Math.round((r.count / total) * 100) : 0;
        return (
          <li key={r.key} title={`${r.label}: ${r.count} (${pct}%)`}>
            <span className="b-label">{r.label}</span>
            <span className="b-track" aria-hidden="true">
              <span className="b-fill" style={{ width: `${total ? (r.count / total) * 100 : 0}%` }} />
            </span>
            <span className="b-val">
              <b>{fmt(r.count, lang)}</b> <span>{pct}%</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export default function ResultsView({ data }) {
  const { t, lang } = useI18n();
  if (!data.ready) {
    return (
      <div className="p-card" role="status">
        <p className="muted">{t("plat.results.notReady", { min: data.minN, n: data.n })}</p>
      </div>
    );
  }
  return (
    <div className="results-list">
      {data.questions.map((q, i) => {
        const rows =
          q.type === "scale"
            ? q.counts.map((c, k) => ({
                key: k,
                count: c,
                label: k === 0 ? `1 · ${t("scale.0")}` : k === 4 ? `5 · ${t("scale.4")}` : String(k + 1),
              }))
            : q.options.map((o, k) => ({ key: k, count: q.counts[k], label: o }));
        return (
          <section className="p-card q-result" key={q.id}>
            <h3>
              <span className="qn">{i + 1}</span> {q.text}
            </h3>
            <p className="muted small">
              {t("plat.results.answered", { n: q.answered })}
              {q.type === "scale" && q.mean != null && ` · ${t("plat.results.mean", { m: fmt(q.mean, lang) })}`}
            </p>
            <Bars rows={rows} total={q.answered} lang={lang} />
          </section>
        );
      })}
    </div>
  );
}
