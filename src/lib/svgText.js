// Text measuring and wrapping for charts drawn as SVG (SVG has no automatic line breaks).
export const CHART_FONT = "Arial, Helvetica, sans-serif";

let ctx = null;
export function textWidth(text, size, bold = false) {
  if (!ctx) ctx = document.createElement("canvas").getContext("2d");
  ctx.font = `${bold ? "bold " : ""}${size}px ${CHART_FONT}`;
  return ctx.measureText(text).width;
}

export function wrap(text, max, width) {
  const lines = [];
  let line = "";
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (width(next) <= max) {
      line = next;
      continue;
    }
    if (line) lines.push(line);
    line = "";
    for (const ch of word) {
      // a word longer than the line is cut
      if (line && width(line + ch) > max) {
        lines.push(line);
        line = "";
      }
      line += ch;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}
