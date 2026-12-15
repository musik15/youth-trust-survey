import { useI18n } from "../i18n/index.jsx";

// Single choice as a set of white pills. `options` are canonical values (saved as they are),
// the visible labels come from the dictionary of the current language.
export default function ChoiceList({ id, options, value, onChange, label }) {
  const { t } = useI18n();
  return (
    <div className="choices" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o} type="button" role="radio" aria-checked={value === o} className={value === o ? "chip on" : "chip"} onClick={() => onChange(o)}>
          {t(`demo.${id}.options.${o}`)}
        </button>
      ))}
    </div>
  );
}
