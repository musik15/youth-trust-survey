import { forwardRef } from "react";
import { CHART_FONT, textWidth, wrap } from "../lib/svgText.js";

// The chart is always drawn on white with fixed colours: it is meant to be saved and put into slides or a paper.
const INK = "#191919";
const SOFT = "#5c5c5c";
const GRID = "#e7e7e7";
const AXIS = "#c2c2c2";
const GROUPS = ["#257de0", "#f47230", "#00b894", "#f2a600"];
const SLICES = [...GROUPS, "#ee7fac", "#008a17"];
const SCALE = ["#84b9f3", "#519ced", "#257de0", "#1b64be", "#0e3d7e"]; // ordered answers: light to dark
const P = 28;

export const colorOf = (series) => GROUPS[series.index];
const sliceColor = (d, i) => (d.type === "scale" ? SCALE : SLICES)[i];

function Lines({ x, y, lines, size = 14, bold = false, fill = INK, anchor = "start" }) {
  return (
    <text x={x} y={y} fontSize={size} fontWeight={bold ? 700 : 400} fill={fill} textAnchor={anchor}>
      {lines.map((l, i) => (
        <tspan key={i} x={x} dy={i ? size * 1.3 : 0}>{l}</tspan>
      ))}
    </text>
  );
}
const fit = (text, max, size, bold) => wrap(text, max, (s) => textWidth(s, size, bold));

// A bar with only its far end rounded.
function hBar(x, y, w, h) {
  const r = Math.min(4, w);
  return `M${x} ${y}h${w - r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${-(w - r)}z`;
}
function vBar(x, base, w, h) {
  const r = Math.min(4, h, w / 2);
  return `M${x} ${base}v${-(h - r)}a${r} ${r} 0 0 1 ${r} ${-r}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - r}z`;
}
function slice(cx, cy, r, from, to) {
  const pt = (a) => [cx + r * Math.sin(a * 2 * Math.PI), cy - r * Math.cos(a * 2 * Math.PI)];
  const [x1, y1] = pt(from);
  const [x2, y2] = pt(to);
  return `M${cx} ${cy}L${x1} ${y1}A${r} ${r} 0 ${to - from > 0.5 ? 1 : 0} 1 ${x2} ${y2}z`;
}

function legend(d, W, y0) {
  const out = [];
  let y = y0;
  for (const s of d.series) {
    const lines = fit(`${s.name} (${s.info})`, W - 2 * P - 20, 14);
    out.push(
      <g key={s.index}>
        <rect x={P} y={y - 11} width={12} height={12} rx={3} fill={colorOf(s)} />
        <Lines x={P + 20} y={y} lines={lines} />
      </g>
    );
    y += lines.length * 18 + 4;
  }
  return [out, y + 8];
}

function bars(d, W, y0) {
  const out = [];
  let y = y0;
  const max = W - 2 * P - 96;
  d.labels.forEach((label, oi) => {
    const lines = fit(label, W - 2 * P, 14, true);
    out.push(<Lines key={`l${oi}`} x={P} y={y} lines={lines} bold />);
    y += (lines.length - 1) * 18 + 9;
    const top = y;
    d.series.forEach((s) => {
      const w = (s.counts[oi] / s.answered) * max;
      out.push(
        <g key={`${oi}-${s.index}`}>
          {w > 0 && <path d={hBar(P, y, w, 20)} fill={colorOf(s)} />}
          <Lines x={P + w + 8} y={y + 15} lines={[`${s.shares[oi]}% (${s.counts[oi]})`]} />
        </g>
      );
      y += 22;
    });
    out.push(<line key={`a${oi}`} x1={P} x2={P} y1={top - 2} y2={y} stroke={AXIS} />);
    y += 28;
  });
  return [out, y - 20];
}

export const columnsFit = (d, W) => ((W - 2 * P - 36) / d.options.length) * 0.8 / d.series.length >= 28;

function columns(d, W, y0) {
  const H = 250;
  const left = P + 36;
  const band = (W - P - left) / d.labels.length;
  const bw = Math.min(56, (band * 0.8) / d.series.length);
  const base = y0 + H + 6;
  const out = [0, 25, 50, 75, 100].map((v) => (
    <g key={`g${v}`}>
      <line x1={left} x2={W - P} y1={base - (v / 100) * H} y2={base - (v / 100) * H} stroke={v ? GRID : AXIS} />
      <Lines x={left - 8} y={base - (v / 100) * H + 4} lines={[`${v}%`]} size={12} fill={SOFT} anchor="end" />
    </g>
  ));
  let deepest = 1;
  d.labels.forEach((label, oi) => {
    const mid = left + band * (oi + 0.5);
    d.series.forEach((s, si) => {
      const x = mid - (bw * d.series.length) / 2 + si * bw;
      const h = (s.counts[oi] / s.answered) * H;
      out.push(
        <g key={`${oi}-${s.index}`}>
          {h > 0 && <path d={vBar(x + 1, base, bw - 2, h)} fill={colorOf(s)} />}
          <Lines x={x + bw / 2} y={base - h - 5} lines={[`${s.shares[oi]}%`]} size={12} anchor="middle" />
        </g>
      );
    });
    const lines = fit(label, band - 8, 13);
    deepest = Math.max(deepest, lines.length);
    out.push(<Lines key={`l${oi}`} x={mid} y={base + 20} lines={lines} size={13} anchor="middle" />);
  });
  return [out, base + 20 + deepest * 17];
}

function pies(d, W, y0) {
  const cols = d.series.length > 1 && W >= 700 ? 2 : 1;
  const cell = (W - 2 * P) / cols;
  const r = d.series.length > 1 ? 74 : Math.min(110, cell / 4.2);
  const out = [];
  let y = y0;
  for (let i = 0; i < d.series.length; i += cols) {
    let bottom = y;
    d.series.slice(i, i + cols).forEach((s, k) => {
      const x = P + k * cell;
      let top = y;
      if (d.grouped) {
        const lines = fit(`${s.name} (${s.info})`, cell - 16, 14, true);
        out.push(<Lines key={`t${s.index}`} x={x} y={top} lines={lines} bold />);
        top += lines.length * 18;
      }
      const cy = top + r + 2;
      let acc = 0;
      d.options.forEach((_, oi) => {
        const part = s.counts[oi] / s.answered;
        if (!part) return;
        out.push(
          part === 1 ? (
            <circle key={`${s.index}-${oi}`} cx={x + r} cy={cy} r={r} fill={sliceColor(d, oi)} />
          ) : (
            <path key={`${s.index}-${oi}`} d={slice(x + r, cy, r, acc, acc + part)} fill={sliceColor(d, oi)} stroke="#fff" strokeWidth={2} strokeLinejoin="round" />
          )
        );
        acc += part;
      });
      const lx = x + 2 * r + 20;
      let ly = top + 16;
      d.labels.forEach((label, oi) => {
        const lines = fit(`${s.shares[oi]}% (${s.counts[oi]}) ${label}`, x + cell - lx - 34, 13);
        out.push(
          <g key={`k${s.index}-${oi}`}>
            <rect x={lx} y={ly - 10} width={11} height={11} rx={3} fill={sliceColor(d, oi)} />
            <Lines x={lx + 18} y={ly} lines={lines} size={13} />
          </g>
        );
        ly += lines.length * 17 + 6;
      });
      bottom = Math.max(bottom, cy + r, ly - 8);
    });
    y = bottom + 34;
  }
  return [out, y - 18];
}

function table(d, W, y0, words) {
  const first = (W - 2 * P) * (d.series.length > 2 ? 0.28 : 0.4);
  const col = (W - 2 * P - first) / d.series.length;
  const right = (i) => P + first + col * (i + 1) - 4;
  const rows = d.labels.map((l, oi) => [l, d.series.map((s) => `${s.shares[oi]}% (${s.counts[oi]})`), false]);
  if (d.type === "scale") rows.push([words.mean, d.series.map((s) => s.meanText), true]);
  rows.push([words.answered, d.series.map((s) => String(s.answered)), true]);
  const out = [];
  let y = y0;
  if (d.grouped) {
    const heads = d.series.map((s) => fit(s.name, col - 14, 13, true));
    const deep = Math.max(...heads.map((h) => h.length));
    heads.forEach((h, i) => out.push(<Lines key={`h${i}`} x={right(i)} y={y + (deep - h.length) * 17} lines={h} size={13} bold anchor="end" />));
    y += deep * 17 - 5;
  } else y -= 12;
  out.push(<line key="top" x1={P} x2={W - P} y1={y} y2={y} stroke={INK} strokeWidth={1.5} />);
  rows.forEach(([label, cells, bold], ri) => {
    const lines = fit(label, first - 10, 14, bold);
    out.push(<Lines key={`r${ri}`} x={P} y={y + 21} lines={lines} bold={bold} />);
    cells.forEach((c, i) => out.push(<Lines key={`c${ri}-${i}`} x={right(i)} y={y + 21} lines={[c]} bold={bold} anchor="end" />));
    y += lines.length * 18 + 13;
    out.push(<line key={`b${ri}`} x1={P} x2={W - P} y1={y} y2={y} stroke={GRID} />);
  });
  return [out, y + 8];
}

// d: chartData() plus labels[], grouped, and name / info / meanText on every series
const ChartSvg = forwardRef(function ChartSvg({ d, kind, W, footer, words }, ref) {
  const title = fit(d.text, W - 2 * P, 20, true);
  let y = P + 16;
  const head = <Lines x={P} y={y} lines={title} size={20} bold />;
  y += title.length * 26 + 10;
  let key = null;
  if (d.grouped && (kind === "bar" || kind === "column")) [key, y] = legend(d, W, y);
  if (kind === "column") y += 6;
  const [body, end] = { bar: bars, column: columns, pie: pies, table }[kind](d, W, y, words);
  const foot = footer.flatMap((f) => fit(f, W - 2 * P, 12));
  const H = Math.ceil(end + 16 + foot.length * 16 + P / 2);
  return (
    <svg ref={ref} xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${W} ${H}`} width={W} height={H} fontFamily={CHART_FONT} role="img" aria-label={d.text}>
      <rect width={W} height={H} fill="#ffffff" />
      {head}
      {key}
      {body}
      <Lines x={P} y={end + 20} lines={foot} size={12} fill={SOFT} />
    </svg>
  );
});
export default ChartSvg;
