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
