// Draws the shareable result image (1080x1920, a story format) on a canvas.
// It contains only the two scores and the percentages, never the answers to the value statements.

const W = 1080;
const H = 1920;
const FONT = '"Onest Variable", system-ui, -apple-system, "Segoe UI", sans-serif';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrap(ctx, text, maxWidth) {
  const words = text.split(/\s+/);
  const lines = [];
  let line = "";
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

// Shrinks the font until the text fits on one line.
function fitFont(ctx, text, weight, size, maxWidth) {
  let s = size;
  do {
    ctx.font = `${weight} ${s}px ${FONT}`;
    s -= 4;
  } while (ctx.measureText(text).width > maxWidth && s > 30);
}

export async function makeShareCard({ dark, title, cta, host, blocks, numberFormat }) {
  const sample = [title, cta, host, ...blocks.flatMap((b) => [b.label, b.note || "", b.outOf])].join(" ") + "0123456789./";
  try {
    await Promise.all([400, 600, 700].map((w) => document.fonts.load(`${w} 48px "Onest Variable"`, sample)));
  } catch {
    /* the system font is used if loading fails */
  }

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  const ink = dark ? "#ffffff" : "#0b0b10";
  const muted = dark ? "#9aa0b4" : "#5e6270";

  // background and soft glows
  ctx.fillStyle = dark ? "#0a0b10" : "#efefef";
  ctx.fillRect(0, 0, W, H);
  let g = ctx.createRadialGradient(W / 2, 520, 0, W / 2, 520, 700);
  g.addColorStop(0, dark ? "rgba(60,170,130,0.28)" : "rgba(104,214,160,0.35)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  g = ctx.createRadialGradient(W / 2, 1450, 0, W / 2, 1450, 800);
  g.addColorStop(0, dark ? "rgba(100,90,255,0.4)" : "rgba(116,101,240,0.42)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // headline
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = ink;
  fitFont(ctx, title, 700, 124, W - 160);
  ctx.fillText(title, W / 2, 290);

  // gradient card
  const cx = 80, cw = W - 160;
  const blockH = 540;
  const cy = 380, ch = blocks.length * blockH + 60;
  const grad = ctx.createLinearGradient(0, cy, 0, cy + ch);
  grad.addColorStop(0, "#5f89c6");
  grad.addColorStop(1, "#6d5dea");
  ctx.save();
  ctx.shadowColor = dark ? "rgba(100,90,255,0.5)" : "rgba(116,101,240,0.5)";
  ctx.shadowBlur = 90;
  ctx.shadowOffsetY = 40;
  roundRect(ctx, cx, cy, cw, ch, 72);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.restore();

  blocks.forEach((b, i) => {
    const top = cy + 30 + i * blockH;
    const left = cx + 60;
    const inner = cw - 120;
    if (i > 0) {
      ctx.fillStyle = "rgba(255,255,255,0.28)";
      ctx.fillRect(left, top - 16, inner, 3);
    }
    ctx.textAlign = "left";
    ctx.fillStyle = "#ffffff";
    fitFont(ctx, b.label, 600, 54, inner);
    ctx.fillText(b.label, left, top + 70);

    ctx.font = `700 190px ${FONT}`;
    const num = numberFormat(b.score);
    ctx.fillText(num, left, top + 270);
    const numW = ctx.measureText(num).width;
    ctx.font = `400 56px ${FONT}`;
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.fillText(b.outOf, left + numW + 24, top + 270);

    // score bar
    const by = top + 310, bh = 34;
    roundRect(ctx, left, by, inner, bh, bh / 2);
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.fill();
    const frac = Math.max(0.04, (b.score - 1) / 4);
    roundRect(ctx, left, by, Math.max(bh, inner * frac), bh, bh / 2);
    ctx.fillStyle = "#4d44ec";
    ctx.fill();

    if (b.note) {
      ctx.font = `400 42px ${FONT}`;
      ctx.fillStyle = "#ffffff";
      wrap(ctx, b.note, inner).slice(0, 2).forEach((line, k) => ctx.fillText(line, left, by + 92 + k * 52));
    }
  });

  // call to action
  const py = cy + ch + 80;
  ctx.font = `600 52px ${FONT}`;
  const ctaW = Math.min(cw, ctx.measureText(cta).width + 140);
  roundRect(ctx, (W - ctaW) / 2, py, ctaW, 116, 58);
  ctx.fillStyle = "#4d44ec";
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.fillText(cta, W / 2, py + 76);
  ctx.font = `400 42px ${FONT}`;
  ctx.fillStyle = muted;
  ctx.fillText(host, W / 2, py + 190);

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob failed"))), "image/png"));
}
