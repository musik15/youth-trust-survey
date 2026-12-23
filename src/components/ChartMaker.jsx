import { useEffect, useMemo, useRef, useState } from "react";
import ChartSvg, { columnsFit } from "./ChartSvg.jsx";
import { useI18n } from "../i18n/index.jsx";
import { MIN_GROUP, chartData, pieFits } from "../lib/breakdown.js";

const KINDS = ["column", "bar", "pie", "table"];

function useChartWidth() {
  const narrow = () => window.innerWidth < 640;
  const [small, setSmall] = useState(narrow);
  useEffect(() => {
    const on = () => setSmall(narrow());
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return small ? 440 : 760;
}

async function savePng(svg, name) {
  const { width, height } = svg.viewBox.baseVal;
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = 1600 / width; // sharp enough for a slide or print
    const canvas = document.createElement("canvas");
    canvas.width = 1600;
    canvas.height = Math.round(height * k);
    canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error("png"))), "image/png"));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${name}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export default function ChartMaker({ data, linked = [], sels = [], names = [] }) {
  const { t, lang } = useI18n();
  const W = useChartWidth();
  const svg = useRef(null);
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState("");
  const [who, setWho] = useState("groups");
  const [kindPick, setKind] = useState("column");
  const [failed, setFailed] = useState(false);

  const first = data.questions.find((q) => !linked.includes(q.id)) || data.questions[0];
  const qid = data.questions.some((q) => q.id === picked) ? picked : first.id;
  const canGroup = sels.length > 0 && !linked.includes(qid); // a question that defines the groups cannot be split by them
  const grouped = canGroup && who === "groups";

  const d = useMemo(() => {
    const num = (n) => new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(n);
    const c = chartData(data, qid, grouped ? sels : null);
    return {
      ...c,
      grouped,
      labels: c.type === "scale" ? c.options.map((n, i) => (i === 0 || i === 4 ? `${n} · ${t(`scale.${i}`)}` : String(n))) : c.options,
      series: c.series.map((s) => {
        const meanText = s.mean == null ? "" : num(s.mean);
        return { ...s, meanText, name: grouped ? names[s.index] : t("plat.breakdown.everyone"), info: `n=${s.answered}${meanText ? `, ${t("plat.chart.mean").toLowerCase()} ${meanText}` : ""}` };
      }),
    };
  }, [data, qid, grouped, sels, names, lang, t]);

  if (!open) {
    return (
      <p className="ch-open">
        <button type="button" className="p-btn primary" onClick={() => setOpen(true)}>{t("plat.chart.create")}</button>
      </p>
    );
  }

  const fits = { bar: true, table: true, pie: pieFits(d), column: columnsFit(d, W) };
  const kind = fits[kindPick] ? kindPick : "bar";
  const date = new Intl.DateTimeFormat(lang, { dateStyle: "medium" }).format(new Date());
  const only = d.series[0];
  const footer = [
    [data.survey && data.survey.title, !grouped && only && only.info, date].filter(Boolean).join(" · "),
    d.type === "multi" && t("plat.chart.multiNote"),
    d.hidden.length > 0 && t("plat.chart.hiddenNote", { names: d.hidden.map((i) => names[i]).join("; "), min: MIN_GROUP }),
  ].filter(Boolean);
  const save = () => {
    setFailed(false);
    const name = d.text.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 60) || "chart";
    savePng(svg.current, name).catch(() => setFailed(true));
  };

  return (
    <section className="p-card">
      <h2 className="p-sub tight">{t("plat.chart.title")}</h2>
      <p className="muted small">{t("plat.chart.help")}</p>
      <label className="p-field">
        <span>{t("plat.chart.question")}</span>
        <select value={qid} onChange={(e) => setPicked(e.target.value)}>
          {data.questions.map((q) => (
            <option key={q.id} value={q.id}>{q.text}</option>
          ))}
        </select>
      </label>
      {canGroup && (
        <>
          <h3 className="g-step">{t("plat.chart.who")}</h3>
          <div className="g-chips" role="group" aria-label={t("plat.chart.who")}>
            {["groups", "all"].map((w) => (
              <button type="button" key={w} className="g-chip" aria-pressed={who === w} onClick={() => setWho(w)}>{t(`plat.chart.${w}`)}</button>
            ))}
          </div>
        </>
      )}
      <h3 className="g-step">{t("plat.chart.kind")}</h3>
      <div className="g-chips" role="group" aria-label={t("plat.chart.kind")}>
        {KINDS.map((k) => (
          <button type="button" key={k} className="g-chip" aria-pressed={kind === k} disabled={!fits[k]} onClick={() => setKind(k)}>{t(`plat.chart.kinds.${k}`)}</button>
        ))}
      </div>
      {!fits.pie && <p className="muted small">{t(d.type === "multi" ? "plat.chart.noPieMulti" : "plat.chart.noPieMany")}</p>}
      {!fits.column && <p className="muted small">{t("plat.chart.noColumn")}</p>}
      {d.series.length ? (
        <>
          <div className="ch-box">
            <ChartSvg ref={svg} d={d} kind={kind} W={W} footer={footer} words={{ mean: t("plat.chart.mean"), answered: t("plat.chart.answered") }} />
          </div>
          <button type="button" className="p-btn primary" onClick={save}>{t("plat.chart.save")}</button>
          {failed && <p className="err" role="alert">{t("plat.chart.failed")}</p>}
        </>
      ) : (
        <p className="muted">{t("plat.breakdown.noAnswers")}</p>
      )}
    </section>
  );
}
