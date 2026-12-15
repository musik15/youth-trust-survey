import { useI18n } from "../i18n/index.jsx";

// A white pill with five segments. Works with mouse, touch and the keyboard (arrow keys or 1-5).
export default function LikertScale({ value, onChange }) {
  const { t } = useI18n();
  const onKey = (e, n) => {
    if (e.key === "ArrowRight" || e.key === "ArrowUp") {
      e.preventDefault();
      onChange(Math.min(5, n + 1));
    } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
      e.preventDefault();
      onChange(Math.max(1, n - 1));
    }
  };
  return (
    <div>
      <div className="pill scale" role="radiogroup" aria-label={t("likertLabel")}>
        {[1, 2, 3, 4, 5].map((n) => {
          const selected = value === n;
          return (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={`${n}, ${t(`scale.${n - 1}`)}`}
              tabIndex={selected || (value == null && n === 1) ? 0 : -1}
              className={selected ? "seg on" : "seg"}
              onClick={() => onChange(n)}
              onKeyDown={(e) => onKey(e, n)}
            >
              {n}
            </button>
          );
        })}
      </div>
      <div className="ends" aria-hidden="true">
        <span>{t("scale.0")}</span>
        <span>{t("scale.4")}</span>
      </div>
    </div>
  );
}
