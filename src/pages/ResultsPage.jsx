import PlatShell, { errorText } from "../components/PlatShell.jsx";
import ResultsView from "../components/ResultsView.jsx";
import { useI18n } from "../i18n/index.jsx";
import { useSession } from "../lib/auth.js";
import { useLoad } from "../lib/hooks.js";
import { api } from "../lib/platform.js";

// Totals of one survey. The owner always sees them; everybody else only if the owner made them public.
export default function ResultsPage({ slug }) {
  const { t } = useI18n();
  const session = useSession();
  const { data, error, loading } = useLoad(() => api.results(slug), [slug, session && session.user.id]);
  return (
    <PlatShell>
      {loading && <p className="muted">{t("plat.take.loading")}</p>}
      {error && (
        <div className="p-card" role="alert">
          <p className="err">{errorText(t, error)}</p>
          <a className="p-link" href={`#/s/${slug}`}>{t("plat.take.start")}</a>
        </div>
      )}
      {data && (
        <>
          <div className="p-head">
            <div>
              <p className="eyebrow">{t("plat.results.title")}</p>
              <h1>{data.title}</h1>
              <p className="muted">{t("plat.results.people", { n: data.n })}</p>
            </div>
          </div>
          <ResultsView data={data} />
          <div className="p-actions">
            {data.status === "open" && <a className="p-btn" href={`#/s/${slug}`}>{t("plat.take.start")}</a>}
            <a className="p-btn primary" href="#/my">{t("plat.take.makeOwn")}</a>
          </div>
        </>
      )}
    </PlatShell>
  );
}
