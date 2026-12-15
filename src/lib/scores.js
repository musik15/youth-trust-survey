// Scores shown on the results page. The same formulas run in server/Code.gs.
//   Trust in institutions = mean of Q1, Q2, Q4 and reversed Q3 (Q3 is worded as cynicism).
//   Civic engagement      = mean of Q10 (my vote matters) and Q11 (I would vote).

export const BINS = 16; // histogram of an index from 1 to 5, in steps of 0.25
export const VALUE_ITEMS = ["Q5", "Q6", "Q7", "Q8", "Q9"];

export function computeScores(a) {
  return {
    trust: (a.Q1 + a.Q2 + (6 - a.Q3) + a.Q4) / 4,
    engagement: (a.Q10 + a.Q11) / 2,
  };
}

export function binOf(value) {
  return Math.min(BINS - 1, Math.floor((value - 1) / 0.25));
}

// Share of respondents who scored lower than `value` (people in the same bin count as half).
export function percentLower(value, bins) {
  const n = bins.reduce((s, c) => s + c, 0);
  if (!n) return null;
  const b = binOf(value);
  let below = 0;
  for (let i = 0; i < b; i++) below += bins[i];
  return Math.round(((below + bins[b] / 2) / n) * 100);
}

// How a single 1-5 answer is grouped on the stacked bars: disagree, neutral, agree.
export function groupOf(answer) {
  return answer <= 2 ? 0 : answer === 3 ? 1 : 2;
}

export function groupShares(counts) {
  const n = counts.reduce((s, c) => s + c, 0) || 1;
  const g = [counts[0] + counts[1], counts[2], counts[3] + counts[4]];
  return g.map((c) => Math.round((c / n) * 100));
}
