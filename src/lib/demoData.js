// Made-up responses used in test mode (when no endpoint is set), so the results page can be shown
// and demoed without real data. The numbers are built with the same formulas as the server.
import { BINS, binOf, computeScores } from "./scores.js";

function mulberry32(seed) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function demoAggregate(n = 120) {
  const rnd = mulberry32(2026);
  const draw = (mean) => {
    let s = 0;
    for (let k = 0; k < 4; k++) s += rnd();
    return Math.min(5, Math.max(1, Math.round(mean + (s - 2) * 1.7)));
  };
  const ids = ["Q1", "Q2", "Q3", "Q4", "Q5", "Q6", "Q7", "Q8", "Q9", "Q10", "Q11"];
  const items = Object.fromEntries(ids.map((q) => [q, [0, 0, 0, 0, 0]]));
  const trustBins = new Array(BINS).fill(0);
  const engBins = new Array(BINS).fill(0);
  let tSum = 0, eSum = 0;
  for (let i = 0; i < n; i++) {
    const z = 2 + rnd() * 1.8; // how trusting this made-up person is
    const a = {
      Q1: draw(z), Q2: draw(z), Q3: draw(6 - z), Q4: draw(z + 0.1),
      Q5: draw(3.8), Q6: draw(3.0), Q7: draw(3.5), Q8: draw(3.2), Q9: draw(3.1),
      Q10: draw(z + 0.3), Q11: draw(3.7),
    };
    ids.forEach((q) => items[q][a[q] - 1]++);
    const s = computeScores(a);
    trustBins[binOf(s.trust)]++;
    engBins[binOf(s.engagement)]++;
    tSum += s.trust;
    eSum += s.engagement;
  }
  const r2 = (x) => Math.round(x * 100) / 100;
  return {
    ok: true, n, ready: true, minN: 10,
    trust: { mean: r2(tSum / n), bins: trustBins },
    engagement: { mean: r2(eSum / n), bins: engBins },
    items,
  };
}
