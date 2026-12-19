// Compares how groups answer. Groups are the options of one single-choice question (age group, gender, ...).
// A group with fewer than MIN_GROUP people is not shown, so nobody can be recognised from a tiny slice.
export const MIN_GROUP = 5;

export const splittable = (questions) => questions.filter((q) => q.type === "single");

// exp = { questions: [{ id, type, text, options }], rows: [{ answers: { [questionId]: value } }] } (the data of survey_export)
export function breakdown(exp, splitId, minN = MIN_GROUP) {
  const split = exp.questions.find((q) => q.id === splitId);
  if (!split) return null;
  const all = split.options.map((label) => ({ label, rows: [] }));
  for (const row of exp.rows) {
    const g = all.find((x) => x.label === row.answers[splitId]);
    if (g) g.rows.push(row);
  }
  const groups = all.filter((g) => g.rows.length > 0); // an option nobody chose is not a group
  const heads = groups.map((g) => ({ label: g.label, n: g.rows.length, shown: g.rows.length >= minN }));

  const questions = exp.questions
    .filter((q) => q.id !== splitId)
    .map((q) => ({
      id: q.id,
      type: q.type,
      text: q.text,
      options: q.options,
      cells: groups.map((g, gi) => {
        if (!heads[gi].shown) return null;
        const given = g.rows.map((r) => r.answers[q.id]).filter((v) => v != null);
        const answered = given.length;
        if (q.type === "scale") {
          return { answered, mean: answered ? given.reduce((a, b) => a + Number(b), 0) / answered : null };
        }
        const counts = q.options.map((o) => given.filter((v) => (Array.isArray(v) ? v.includes(o) : v === o)).length);
        return { answered, counts, shares: counts.map((c) => (answered ? Math.round((c / answered) * 100) : 0)) };
      }),
    }));
  return { split: { id: split.id, text: split.text }, groups: heads, questions };
}

const pct = (c, total) => (total ? Math.round((c / total) * 100) : 0);

// Who answered: for every single-choice question, how many people chose each option. Options nobody chose are left out.
export function profile(exp) {
  return splittable(exp.questions).map((q) => {
    const given = exp.rows.map((r) => r.answers[q.id]).filter((v) => v != null);
    const total = given.length;
    const rows = q.options
      .map((label) => ({ label, count: given.filter((v) => v === label).length }))
      .filter((r) => r.count > 0)
      .map((r) => ({ ...r, pct: pct(r.count, total) }));
    return { id: q.id, text: q.text, total, rows };
  });
}

// Counts of people by two single-choice questions (for example age x gender), with totals.
// Only people who answered both questions are counted; options nobody chose are left out.
export function crosstab(exp, rowId, colId) {
  const rq = exp.questions.find((q) => q.id === rowId);
  const cq = exp.questions.find((q) => q.id === colId);
  if (!rq || !cq || rowId === colId) return null;
  const pairs = exp.rows
    .map((r) => [r.answers[rowId], r.answers[colId]])
    .filter(([a, b]) => a != null && b != null);
  const count = (a, b) => pairs.filter((p) => p[0] === a && p[1] === b).length;
  const rowLabels = rq.options.filter((a) => pairs.some((p) => p[0] === a));
  const colLabels = cq.options.filter((b) => pairs.some((p) => p[1] === b));
  const cells = rowLabels.map((a) => colLabels.map((b) => count(a, b)));
  const rowTotals = cells.map((r) => r.reduce((x, y) => x + y, 0));
  const colTotals = colLabels.map((_, ci) => cells.reduce((x, r) => x + r[ci], 0));
  return { rowText: rq.text, colText: cq.text, rowLabels, colLabels, cells, rowTotals, colTotals, total: pairs.length };
}
