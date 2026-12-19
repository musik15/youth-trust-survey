import { useMemo, useState } from "react";
import Summary from "./Summary.jsx";
import { errorText } from "./PlatShell.jsx";
import { useI18n } from "../i18n/index.jsx";
import { MIN_GROUP, breakdown, splittable } from "../lib/breakdown.js";
import { useLoad } from "../lib/hooks.js";
import { api } from "../lib/platform.js";

const fmt = (n, lang) => new Intl.NumberFormat(lang, { maximumFractionDigits: 2 }).format(n);

function ScaleRows({ q, groups, lang, t }) {
  return (
    <ul className="bars">
      {groups.map((g, gi) => {
        const c = q.cells[gi];
        const ok = c && c.mean != null;
        return (
          <li key={g.label} title={ok ? `${g.label}: ${fmt(c.mean, lang)}` : g.label}>
            <span className="b-label">{g.label}</span>
            <span className="b-track" aria-hidden="true">
              <span className="b-fill" style={{ width: ok ? `${(c.mean / 5) * 100}%` : 0 }} />
            </span>
            <span className="b-val">{ok ? <b>{fmt(c.mean, lang)}</b> : <span>{g.shown ? "–" : t("plat.breakdown.hiddenShort")}</span>}</span>
          </li>
        );
      })}
    </ul>
  );
}

function ChoiceTable({ q, groups, t }) {
  return (
    <div className="bk-scroll">
      <table className="bk-table">
        <thead>
          <tr>
            <th scope="col"><span className="sr-only">{q.text}</span></th>
            {groups.map((g) => (
              <th scope="col" key={g.label}>{g.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {q.options.map((o, oi) => (
            <tr key={o}>
              <th scope="row">{o}</th>
              {groups.map((g, gi) => {
                const c = q.cells[gi];
                return (
                  <td key={g.label} title={c ? `${g.label} · ${o}: ${c.counts[oi]}` : t("plat.breakdown.hiddenShort")}>
                    {c ? (
                      <span className="bk-cell" style={{ "--w": `${c.shares[oi]}%` }}>
                        <span>{c.shares[oi]}%</span>
                        <i>{c.counts[oi]}</i>
                      </span>
                    ) : (
                      <span className="muted">–</span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function Breakdown({ slug, count }) {
  const { t, lang } = useI18n();
  const { data, error, loading } = useLoad(() => api.exportSurvey(slug), [slug, count]);
  const [picked, setPicked] = useState("");
  const singles = useMemo(() => (data ? splittable(data.questions) : []), [data]);
  const splitId = singles.some((q) => q.id === picked) ? picked : singles[0] && singles[0].id;
  const result = useMemo(() => (data && splitId ? breakdown(data, splitId) : null), [data, splitId]);

  if (error) return <p className="err" role="alert">{errorText(t, error)}</p>;
  if (loading && !data) return <p className="muted">{t("plat.dash.loading")}</p>;
  if (!data) return null;
  if (!result || data.questions.length < 2) {
    return (
      <>
        <Summary data={data} />
        <section className="p-card">
          <h2 className="p-sub tight">{t("plat.breakdown.title")}</h2>
          <p className="muted">{t("plat.breakdown.needSingle")}</p>
        </section>
      </>
    );
  }
  return (
    <>
      <Summary data={data} />
      <section className="p-card">
        <h2 className="p-sub tight">{t("plat.breakdown.title")}</h2>
        <p className="muted small">{t("plat.breakdown.help", { min: MIN_GROUP })}</p>
        <label className="p-field">
          <span>{t("plat.breakdown.splitBy")}</span>
          <select value={splitId} onChange={(e) => setPicked(e.target.value)}>
            {singles.map((q) => (
              <option key={q.id} value={q.id}>{q.text}</option>
            ))}
          </select>
        </label>
        <ul className="bk-groups">
          {result.groups.map((g) => (
            <li key={g.label} className={g.shown ? "" : "off"}>
              <b>{g.label}</b>
              <span>{g.shown ? t("plat.breakdown.people", { n: g.n }) : t("plat.breakdown.hidden", { n: g.n, min: MIN_GROUP })}</span>
            </li>
          ))}
        </ul>
      </section>
      <div className="results-list">
        {result.questions.map((q) => (
          <section className="p-card q-result" key={q.id}>
            <h3>{q.text}</h3>
            <p className="muted small">{q.type === "scale" ? t("plat.breakdown.avgNote") : t("plat.breakdown.shareNote")}</p>
            {q.type === "scale" ? <ScaleRows q={q} groups={result.groups} lang={lang} t={t} /> : <ChoiceTable q={q} groups={result.groups} t={t} />}
          </section>
        ))}
      </div>
    </>
  );
}
