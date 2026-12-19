import { useMemo, useState } from "react";
import { useI18n } from "../i18n/index.jsx";
import { crosstab, profile, splittable } from "../lib/breakdown.js";

// Plain tables with the numbers: who answered, and how many people there are in each pair of groups.
export default function Summary({ data }) {
  const { t } = useI18n();
  const singles = useMemo(() => splittable(data.questions), [data]);
  const prof = useMemo(() => profile(data), [data]);
  const [rowPick, setRowPick] = useState("");
  const [colPick, setColPick] = useState("");
  const ids = singles.map((q) => q.id);
  const rowId = ids.includes(rowPick) ? rowPick : ids[0];
  const colId = ids.includes(colPick) && colPick !== rowId ? colPick : ids.find((i) => i !== rowId);
  const cross = useMemo(() => (rowId && colId ? crosstab(data, rowId, colId) : null), [data, rowId, colId]);

  if (!singles.length) return null;
  return (
    <>
      <section className="p-card">
        <h2 className="p-sub tight">{t("plat.summary.title")}</h2>
        <p className="muted small">{t("plat.summary.help")}</p>
        <div className="bk-scroll">
          <table className="sum-table">
            <thead>
              <tr>
                <th scope="col"><span className="sr-only">{t("plat.summary.title")}</span></th>
                <th scope="col" className="c-num">{t("plat.summary.people")}</th>
                <th scope="col" className="c-num">{t("plat.summary.share")}</th>
              </tr>
            </thead>
            {prof.map((q) => (
              <tbody key={q.id}>
                <tr className="sum-head">
                  <th scope="colgroup" colSpan={3}>
                    {q.text} <span className="muted">· {t("plat.summary.answered", { n: q.total })}</span>
                  </th>
                </tr>
                {q.rows.map((r) => (
                  <tr key={r.label}>
                    <th scope="row">{r.label}</th>
                    <td className="c-num">{r.count}</td>
                    <td className="c-num">{r.pct}%</td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      </section>

      {singles.length >= 2 && (
        <section className="p-card">
          <h2 className="p-sub tight">{t("plat.summary.crossTitle")}</h2>
          <p className="muted small">{t("plat.summary.crossHelp")}</p>
          <div className="sum-pick">
            <label className="p-field">
              <span>{t("plat.summary.rows")}</span>
              <select value={rowId} onChange={(e) => setRowPick(e.target.value)}>
                {singles.map((q) => (
                  <option key={q.id} value={q.id}>{q.text}</option>
                ))}
              </select>
            </label>
            <label className="p-field">
              <span>{t("plat.summary.cols")}</span>
              <select value={colId} onChange={(e) => setColPick(e.target.value)}>
                {singles.filter((q) => q.id !== rowId).map((q) => (
                  <option key={q.id} value={q.id}>{q.text}</option>
                ))}
              </select>
            </label>
          </div>
          {cross && cross.total > 0 ? (
            <div className="bk-scroll">
              <table className="sum-table cross">
                <thead>
                  <tr>
                    <th scope="col"><span className="sr-only">{cross.rowText}</span></th>
                    {cross.colLabels.map((c) => (
                      <th scope="col" className="c-num" key={c}>{c}</th>
                    ))}
                    <th scope="col" className="c-num total">{t("plat.summary.total")}</th>
                  </tr>
                </thead>
                <tbody>
                  {cross.rowLabels.map((r, ri) => (
                    <tr key={r}>
                      <th scope="row">{r}</th>
                      {cross.cells[ri].map((n, ci) => (
                        <td className={`c-num${n === 0 ? " zero" : ""}`} key={ci}>{n}</td>
                      ))}
                      <td className="c-num total">{cross.rowTotals[ri]}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row">{t("plat.summary.total")}</th>
                    {cross.colTotals.map((n, ci) => (
                      <td className="c-num total" key={ci}>{n}</td>
                    ))}
                    <td className="c-num total">{cross.total}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          ) : (
            <p className="muted">{t("plat.summary.noPairs")}</p>
          )}
        </section>
      )}
    </>
  );
}
