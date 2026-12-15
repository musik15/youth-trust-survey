import { useEffect } from "react";
import { useI18n } from "../i18n/index.jsx";
import { HAS_SUPABASE } from "../lib/backend.js";
import { signOut, useSession } from "../lib/auth.js";
import { navigate } from "../lib/router.js";
import LangSwitch from "./LangSwitch.jsx";
import ThemeToggle from "./ThemeToggle.jsx";

// A sign-in is required: send visitors to the login page.
export function useRequireSession() {
  const session = useSession();
  useEffect(() => {
    // Only redirect while we are still on a page that needs the sign-in (signing out already moved us home).
    if (!session && /^#\/my(\/|$)/.test(window.location.hash)) navigate("/login");
  }, [session]);
  return session;
}

export function errorText(t, e) {
  const code = e && e.code;
  const key = `plat.errors.${code}`;
  const text = t(key);
  return text === key ? t("plat.errors.unknown") : text;
}

export function SetupNotice() {
  const { t } = useI18n();
  return (
    <div className="p-card notice" role="status">
      <h2>{t("plat.setup.title")}</h2>
      <p>{t("plat.setup.text")}</p>
    </div>
  );
}

// The frame of every page of the survey platform: navigation, account, language and theme.
export default function PlatShell({ children }) {
  const { t } = useI18n();
  const session = useSession();
  return (
    <>
      <header className="plat-bar">
        <a className="plat-brand" href="#/">
          <span className="dot" aria-hidden="true" />
          {t("plat.nav.home")}
        </a>
        <nav className="plat-nav">
          {session ? <a href="#/my">{t("plat.nav.my")}</a> : <a href="#/login">{t("plat.nav.signIn")}</a>}
        </nav>
        <span className="grow" />
        {session && (
          <>
            <span className="plat-user" title={session.user.email}>
              {session.user.email}
            </span>
            <button
              type="button"
              className="p-link"
              onClick={() => {
                signOut();
                navigate("/");
              }}
            >
              {t("plat.nav.signOut")}
            </button>
          </>
        )}
        <LangSwitch />
        <ThemeToggle />
      </header>
      <main className="plat">{HAS_SUPABASE ? children : <SetupNotice />}</main>
    </>
  );
}
