// Compares how groups answer. A group is a set of conditions on single-choice questions, for example
// gender = Female AND age = 21-24 or 25-34. Groups smaller than MIN_GROUP are not shown, so nobody can be
// recognised from a tiny slice.
export const MIN_GROUP = 5;
export const MAX_GROUPS = 4; // one colour per group
export const MAX_LINKED = 3;

export const splittable = (questions) => questions.filter((q) => q.type === "single");

// The questions about the person usually come last, so the last two single-choice questions are linked at first.
// At least one question is always left over to compare.
export function defaultLinked(questions) {
  const max = Math.min(2, questions.length - 1);
  return max < 1 ? [] : splittable(questions).slice(-max).map((q) => q.id);
}

// sel = { [questionId]: ["Option", ...] }. No options picked for a question means any answer.
const matches = (row, sel) => Object.entries(sel).every(([id, opts]) => !opts.length || opts.includes(row.answers[id]));

export const groupName = (sel, linked, anyone) =>
  linked.map((id) => (sel[id] || []).join(", ")).filter(Boolean).join(" · ") || anyone;

// The biggest combinations of answers to the linked questions, in the order of the options.
export function suggestGroups(exp, linked, max = MAX_GROUPS) {
  const qs = linked.map((id) => exp.questions.find((q) => q.id === id)).filter(Boolean);
  if (!qs.length) return [];
  const combos = qs.reduce((acc, q) => acc.flatMap((sel) => q.options.map((o) => ({ ...sel, [q.id]: [o] }))), [{}]);
  return combos
    .map((sel, i) => ({ sel, i, n: exp.rows.filter((r) => matches(r, sel)).length }))
    .filter((c) => c.n > 0)
    .sort((x, y) => y.n - x.n || x.i - y.i)
    .slice(0, max)
    .sort((x, y) => x.i - y.i)
    .map((c) => c.sel);
}

// exp = { questions: [{ id, type, text, options }], rows: [{ answers: { [questionId]: value } }] } (the data of survey_export)
// Every question outside the linked ones, with one cell per group (null when the group is too small).
export function compareGroups(exp, linked, sels, minN = MIN_GROUP) {
  const members = sels.map((sel) => exp.rows.filter((r) => matches(r, sel)));
  const groups = members.map((m) => ({ n: m.length, shown: m.length >= minN }));
  const questions = exp.questions
    .filter((q) => !linked.includes(q.id))
    .map((q) => ({
      id: q.id,
      type: q.type,
      text: q.text,
      options: q.options,
      cells: members.map((m, gi) => {
        if (!groups[gi].shown) return null;
        const given = m.map((r) => r.answers[q.id]).filter((v) => v != null);
        const answered = given.length;
        if (q.type === "scale") {
          return { answered, mean: answered ? given.reduce((x, y) => x + Number(y), 0) / answered : null };
        }
        const counts = q.options.map((o) => given.filter((v) => (Array.isArray(v) ? v.includes(o) : v === o)).length);
        return { answered, counts, shares: counts.map((c) => pct(c, answered)) };
      }),
    }));
  return { groups, questions };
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

// Data for one chart: the answers to one question, for everyone (sels = null) or for each group.
// Groups under the minimum come back in `hidden` by index and are never drawn.
export function chartData(exp, questionId, sels = null, minN = MIN_GROUP) {
  const q = exp.questions.find((x) => x.id === questionId);
  if (!q) return null;
  const options = q.type === "scale" ? [1, 2, 3, 4, 5] : q.options;
  const hidden = [];
  const series = [];
  (sels || [null]).forEach((sel, index) => {
    const people = sel ? exp.rows.filter((r) => matches(r, sel)) : exp.rows;
    if (sel && people.length < minN) return hidden.push(index);
    const given = people.map((r) => r.answers[q.id]).filter((v) => v != null).map((v) => (q.type === "scale" ? Number(v) : v));
    if (!given.length) return;
    const counts = options.map((o) => given.filter((v) => (Array.isArray(v) ? v.includes(o) : v === o)).length);
    series.push({
      index,
      answered: given.length,
      counts,
      shares: counts.map((c) => pct(c, given.length)),
      mean: q.type === "scale" ? given.reduce((x, y) => x + y, 0) / given.length : null,
    });
  });
  return { id: q.id, type: q.type, text: q.text, options, series, hidden };
}

export const MAX_SLICES = 6;
// A pie needs parts of one whole, so not for "several answers"; too many slices cannot be read either.
export const pieFits = (d) => d.type !== "multi" && d.options.length <= MAX_SLICES;
