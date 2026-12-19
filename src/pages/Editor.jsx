import { useEffect, useState } from "react";
import PlatShell, { errorText, useRequireSession } from "../components/PlatShell.jsx";
import { useI18n } from "../i18n/index.jsx";
import { useLoad } from "../lib/hooks.js";
import { api } from "../lib/platform.js";
import { navigate } from "../lib/router.js";

const TYPES = ["scale", "single", "multi"];
let seq = 0;
const blank = (type) => ({ key: ++seq, type, text: "", options: type === "scale" ? [] : ["", ""], required: true });
// Empty rows are ignored, so people can leave a spare row without an error.
const cleanOptions = (options) => options.map((x) => x.trim()).filter(Boolean);
const padOptions = (options) => (options.length >= 2 ? options : [...options, ...Array(2 - options.length).fill("")]);

// Returns an error code (see plat.errors) or "".
function check(title, questions, publish) {
  if (title.trim().length < 3 || title.trim().length > 120) return "invalid_title";
  if (questions.length > 30) return "too_many_questions";
  if (publish && questions.length === 0) return "no_questions";
  for (const q of questions) {
    const text = q.text.trim();
    if (text.length < 3 || text.length > 300) return "invalid_question_text";
    if (q.type !== "scale") {
      const opts = cleanOptions(q.options);
      if (opts.length < 2 || opts.length > 12 || opts.some((o) => o.length > 80)) return "invalid_options";
      if (new Set(opts).size !== opts.length) return "duplicate_options";
    }
  }
  return "";
}

export default function Editor({ id }) {
  const { t } = useI18n();
  const session = useRequireSession();
  const { data, error: loadError, loading } = useLoad(() => (id && session ? api.getMine(id) : Promise.resolve(null)), [id, session && session.user.id]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [questions, setQuestions] = useState([]);
  const [locked, setLocked] = useState(false);
  const [meta, setMeta] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!data) return;
    setTitle(data.title);
    setDescription(data.description || "");
    setQuestions(data.questions.map((q) => ({ key: ++seq, type: q.type, text: q.text, options: q.type === "scale" ? [] : padOptions(q.options || []), required: q.required })));
    setLocked(data.responses > 0);
    setMeta({ status: data.status, public_results: data.public_results });
  }, [data]);

  const update = (key, patch) => setQuestions((qs) => qs.map((q) => (q.key === key ? { ...q, ...patch } : q)));
  // Ready-made questions about the person: age group and gender. Optional, so people can skip them.
  const addTemplate = (kind) =>
    setQuestions((qs) => [
      ...qs,
      { key: ++seq, type: "single", text: t(`plat.edit.tpl.${kind}.text`), options: t(`plat.edit.tpl.${kind}.options`).split("|"), required: true },
    ]);
  const setOption = (key, j, value) =>
    setQuestions((qs) => qs.map((q) => (q.key === key ? { ...q, options: q.options.map((o, k) => (k === j ? value : o)) } : q)));
  const addOption = (key, focus = true) => {
    setQuestions((qs) => qs.map((q) => (q.key === key && q.options.length < 12 ? { ...q, options: [...q.options, ""] } : q)));
    if (focus) {
      setTimeout(() => {
        const rows = document.querySelectorAll(`[data-opts="${key}"] input`);
        if (rows.length) rows[rows.length - 1].focus();
      }, 0);
    }
  };
  const removeOption = (key, j) =>
    setQuestions((qs) => qs.map((q) => (q.key === key && q.options.length > 2 ? { ...q, options: q.options.filter((_, k) => k !== j) } : q)));
  const move = (index, d) =>
    setQuestions((qs) => {
      const a = qs.slice();
      const j = index + d;
      if (j < 0 || j >= a.length) return qs;
      [a[index], a[j]] = [a[j], a[index]];
      return a;
    });

  const save = async (publish) => {
    const code = check(title, questions, publish);
    if (code) return setError(t(`plat.errors.${code}`));
    setBusy(true);
    setError("");
    try {
      const payload = questions.map((q) => ({
        type: q.type,
        text: q.text.trim(),
        options: q.type === "scale" ? null : cleanOptions(q.options),
        required: q.required,
      }));
      const s = await api.save({ id, title: title.trim(), description: description.trim(), questions: payload });
      if (publish) await api.settings(s.id, "open", meta ? meta.public_results : false);
      navigate(`/my/${s.id}`);
    } catch (e) {
      setError(errorText(t, e));
    } finally {
      setBusy(false);
    }
  };

  const isDraft = !id || (meta && meta.status === "draft");

  return (
    <PlatShell>
      <div className="p-head">
        <h1>{id ? t("plat.edit.titleEdit") : t("plat.edit.titleNew")}</h1>
      </div>
      {id && loading && <p className="muted">{t("plat.dash.loading")}</p>}
      {loadError && <p className="err" role="alert">{errorText(t, loadError)}</p>}
      {(!id || data) && (
        <form
          className="editor"
          onSubmit={(e) => {
            e.preventDefault();
            save(false);
          }}
        >
          <div className="p-card">
            <label className="p-field">
              <span>{t("plat.edit.name")}</span>
              <input value={title} maxLength={120} placeholder={t("plat.edit.namePh")} onChange={(e) => setTitle(e.target.value)} />
            </label>
            <label className="p-field">
              <span>{t("plat.edit.desc")}</span>
              <textarea rows={3} value={description} maxLength={1000} placeholder={t("plat.edit.descPh")} onChange={(e) => setDescription(e.target.value)} />
            </label>
          </div>

          <h2 className="p-sub">{t("plat.edit.questions")}</h2>
          {locked && <p className="p-note" role="status">{t("plat.edit.locked")}</p>}

          {questions.map((q, i) => (
            <fieldset className="p-card q-edit" key={q.key} disabled={locked}>
              <div className="q-top">
                <span className="qn">{i + 1}</span>
                <span className="q-type" title={t("plat.edit.qType")}>{t(`plat.types.${q.type}`)}</span>
                <span className="grow" />
                {!locked && (
                  <>
                    <button type="button" className="icon-sm" onClick={() => move(i, -1)} disabled={i === 0} aria-label={t("plat.edit.up")} title={t("plat.edit.up")}>↑</button>
                    <button type="button" className="icon-sm" onClick={() => move(i, 1)} disabled={i === questions.length - 1} aria-label={t("plat.edit.down")} title={t("plat.edit.down")}>↓</button>
                    <button type="button" className="icon-sm danger" onClick={() => setQuestions((qs) => qs.filter((x) => x.key !== q.key))} aria-label={t("plat.edit.remove")} title={t("plat.edit.remove")}>×</button>
                  </>
                )}
              </div>
              <p className="q-hint">{t(`plat.edit.typeHint.${q.type}`)}</p>
              <label className="p-field">
                <span>{t("plat.edit.qText")}</span>
                <input value={q.text} maxLength={300} placeholder={t("plat.edit.qPh")} onChange={(e) => update(q.key, { text: e.target.value })} />
              </label>
              {q.type !== "scale" && (
                <div className="p-field" role="group" aria-label={t("plat.edit.options")}>
                  <span>{t("plat.edit.options")}</span>
                  <ul className="opt-list" data-opts={q.key}>
                    {q.options.map((o, j) => (
                      <li className="opt-row" key={j}>
                        <span className={`opt-mark ${q.type}`} aria-hidden="true" />
                        <input
                          value={o}
                          maxLength={80}
                          placeholder={t("plat.edit.optionPh", { n: j + 1 })}
                          aria-label={t("plat.edit.optionPh", { n: j + 1 })}
                          onChange={(e) => setOption(q.key, j, e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault(); // Enter adds the next option instead of saving the form
                              if (j === q.options.length - 1 && o.trim()) addOption(q.key);
                              else {
                                const rows = e.currentTarget.closest("ul").querySelectorAll("input");
                                if (rows[j + 1]) rows[j + 1].focus();
                              }
                            }
                          }}
                        />
                        {!locked && (
                          <button type="button" className="icon-sm danger" disabled={q.options.length <= 2} onClick={() => removeOption(q.key, j)} aria-label={t("plat.edit.removeOption")} title={t("plat.edit.removeOption")}>×</button>
                        )}
                      </li>
                    ))}
                    {!locked && q.options.length < 12 && (
                      <li className="opt-row opt-add">
                        <span className={`opt-mark ${q.type} ghost`} aria-hidden="true" />
                        <button type="button" className="opt-add-btn" onClick={() => addOption(q.key)}>
                          <span aria-hidden="true">+</span> {t("plat.edit.addOption")}
                        </button>
                      </li>
                    )}
                  </ul>
                  <small>{t("plat.edit.optionsHint")}</small>
                </div>
              )}
              <label className="p-check">
                <input type="checkbox" checked={q.required} onChange={(e) => update(q.key, { required: e.target.checked })} />
                <span>{t("plat.edit.required")}</span>
              </label>
            </fieldset>
          ))}

          {!locked && (
            <div className="add-row">
              {TYPES.map((type) => (
                <button type="button" className="p-btn" key={type} onClick={() => setQuestions((qs) => [...qs, blank(type)])}>
                  + {t(`plat.types.${type}`)}
                </button>
              ))}
            </div>
          )}
          {!locked && (
            <>
              <p className="muted small q-quick">{t("plat.edit.quick")}</p>
              <div className="add-row">
                {["age", "gender", "work"].map((kind) => (
                  <button type="button" className="p-btn" key={kind} onClick={() => addTemplate(kind)}>
                    {t(`plat.edit.tpl.${kind}.label`)}
                  </button>
                ))}
              </div>
            </>
          )}

          {error && <p className="err" role="alert">{error}</p>}
          <div className="p-actions">
            {isDraft ? (
              <>
                <button type="submit" className="p-btn" disabled={busy}>{busy ? t("plat.edit.saving") : t("plat.edit.save")}</button>
                <button type="button" className="p-btn primary" disabled={busy} onClick={() => save(true)}>{t("plat.edit.saveOpen")}</button>
              </>
            ) : (
              <button type="submit" className="p-btn primary" disabled={busy}>{busy ? t("plat.edit.saving") : t("plat.edit.saveChanges")}</button>
            )}
            <a className="p-link" href={id ? `#/my/${id}` : "#/my"}>{t("plat.edit.cancel")}</a>
          </div>
        </form>
      )}
    </PlatShell>
  );
}
