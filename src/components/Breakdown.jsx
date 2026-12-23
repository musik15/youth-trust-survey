import { useMemo, useState } from "react";
import ChartMaker from "./ChartMaker.jsx";
import Summary from "./Summary.jsx";
import { errorText } from "./PlatShell.jsx";
import { useI18n } from "../i18n/index.jsx";
import { MAX_GROUPS, MAX_LINKED, MIN_GROUP, compareGroups, defaultLinked, groupName, splittable, suggestGroups } from "../lib/breakdown.js";
import { useLoad } from "../lib/hooks.js";
import { api } from "../lib/platform.js";

const fmt = (n, lang) => new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(n);
const toggle = (list, x) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);

function Bar({ group, width, value, note, title }) {
  return (
    <li title={title}>
      <span className="g-name">{group.name}</span>
      <span className="g-track" aria-hidden="true">
        <span className={`g-fill c${group.color}`} style={{ width: `${width}%` }} />
      </span>
      <span className="g-val"><b>{value}</b> <span>{note}</span></span>
    </li>
  );
}

function QuestionChart({ q, groups, lang, t }) {
  const shown = groups.map((g, gi) => ({ g, c: q.cells[gi] })).filter((x) => x.c && x.c.answered > 0);
  if (!shown.length) return <p className="muted">{t("plat.breakdown.noAnswers")}</p>;
  if (q.type === "scale") {
    return (
      <ul className="g-bars">
        {shown.map(({ g, c }) => (
          <Bar key={g.key} group={g} width={(c.mean / 5) * 100} value={fmt(c.mean, lang)} note={`n=${c.answered}`} title={`${g.name}: ${fmt(c.mean, lang)} / 5, n=${c.answered}`} />
        ))}
      </ul>
    );
  }
  return q.options.map((o, oi) => (
    <div className="g-option" key={o}>
      <h4>{o}</h4>
      <ul className="g-bars">
        {shown.map(({ g, c }) => (
          <Bar key={g.key} group={g} width={c.shares[oi]} value={`${c.shares[oi]}%`} note={`${c.counts[oi]}/${c.answered}`} title={`${g.name} · ${o}: ${c.counts[oi]} / ${c.answered}`} />
        ))}
      </ul>
    </div>
  ));
}

function Compare({ data }) {
  const { t, lang } = useI18n();
  const singles = useMemo(() => splittable(data.questions), [data]);
  const [linked, setLinked] = useState(() => defaultLinked(data.questions));
  const [custom, setCustom] = useState(null); // null: suggested groups
  const sels = useMemo(() => custom || suggestGroups(data, linked), [custom, data, linked]);
  const result = useMemo(() => compareGroups(data, linked, sels), [data, linked, sels]);
  const groups = sels.map((sel, i) => ({ ...result.groups[i], key: i, color: i + 1, name: groupName(sel, linked, t("plat.breakdown.everyone")) }));
  const ordered = data.questions.filter((q) => linked.includes(q.id));

  const link = (id) => {
    setLinked((l) => toggle(l, id));
    setCustom(null);
  };
  // One question must stay linked, and one must be left over to compare.
  const linkOff = (id) =>
    linked.includes(id) ? linked.length === 1 : linked.length >= Math.min(MAX_LINKED, data.questions.length - 1);
  const pick = (gi, id, o) => setCustom(sels.map((s, i) => (i === gi ? { ...s, [id]: toggle(s[id] || [], o) } : s)));

  return (
    <>
      <section className="p-card">
        <h2 className="p-sub tight">{t("plat.breakdown.title")}</h2>
        <p className="muted small">{t("plat.breakdown.help", { min: MIN_GROUP })}</p>

        <h3 className="g-step">{t("plat.breakdown.linkTitle")}</h3>
        <div className="g-chips" role="group" aria-label={t("plat.breakdown.linkTitle")}>
          {singles.map((q) => (
            <button type="button" key={q.id} className="g-chip" aria-pressed={linked.includes(q.id)} disabled={linkOff(q.id)} onClick={() => link(q.id)}>
              {q.text}
            </button>
          ))}
        </div>

        <h3 className="g-step">{t("plat.breakdown.groupsTitle")}</h3>
        <p className="muted small">{t("plat.breakdown.groupsHelp")}</p>
        <ul className="g-groups">
          {groups.map((g, gi) => (
            <li key={g.key}>
              <div className="g-head">
                <span className={`g-dot c${g.color}`} aria-hidden="true" />
                <b>{g.name}</b>
                <span className="muted small">{g.shown ? t("plat.breakdown.people", { n: g.n }) : t("plat.breakdown.hidden", { n: g.n, min: MIN_GROUP })}</span>
                {groups.length > 1 && (
                  <button type="button" className="g-x" aria-label={`${t("plat.breakdown.removeGroup")}: ${g.name}`} onClick={() => setCustom(sels.filter((_, i) => i !== gi))}>×</button>
                )}
              </div>
              {ordered.map((q) => (
                <div className="g-chips" role="group" aria-label={`${g.name}: ${q.text}`} key={q.id}>
                  {q.options.map((o) => (
                    <button type="button" key={o} className="g-chip sm" aria-pressed={(sels[gi][q.id] || []).includes(o)} onClick={() => pick(gi, q.id, o)}>
                      {o}
                    </button>
                  ))}
                </div>
              ))}
            </li>
          ))}
        </ul>
        <div className="g-actions">
          {groups.length < MAX_GROUPS && (
            <button type="button" className="p-btn" onClick={() => setCustom([...sels, {}])}>{t("plat.breakdown.addGroup")}</button>
          )}
          {custom && <button type="button" className="p-btn" onClick={() => setCustom(null)}>{t("plat.breakdown.reset")}</button>}
        </div>
      </section>

      <ChartMaker data={data} linked={linked} sels={sels} names={groups.map((g) => g.name)} />

      <div className="results-list">
        {result.questions.map((q) => (
          <section className="p-card q-result" key={q.id}>
            <h3>{q.text}</h3>
            <p className="muted small">{q.type === "scale" ? t("plat.breakdown.avgNote") : t("plat.breakdown.shareNote")}</p>
            <QuestionChart q={q} groups={groups} lang={lang} t={t} />
          </section>
        ))}
      </div>
    </>
  );
}

export default function Breakdown({ slug, count }) {
  const { t } = useI18n();
  const { data, error, loading } = useLoad(() => api.exportSurvey(slug), [slug, count]);

  if (error) return <p className="err" role="alert">{errorText(t, error)}</p>;
  if (loading && !data) return <p className="muted">{t("plat.dash.loading")}</p>;
  if (!data) return null;
  return (
    <>
      <Summary data={data} />
      {defaultLinked(data.questions).length ? (
        <Compare key={slug} data={data} />
      ) : (
        <>
          <ChartMaker data={data} />
          <section className="p-card">
            <h2 className="p-sub tight">{t("plat.breakdown.title")}</h2>
            <p className="muted">{t("plat.breakdown.needSingle")}</p>
          </section>
        </>
      )}
    </>
  );
}
