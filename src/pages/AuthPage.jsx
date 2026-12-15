import { useEffect, useState } from "react";
import PlatShell from "../components/PlatShell.jsx";
import { useI18n } from "../i18n/index.jsx";
import { signIn, signUp, useSession } from "../lib/auth.js";
import { navigate } from "../lib/router.js";

export default function AuthPage({ mode }) {
  const { t } = useI18n();
  const session = useSession();
  const up = mode === "signup";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  useEffect(() => {
    if (session) navigate("/my");
  }, [session]);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    setInfo("");
    try {
      if (up) {
        const r = await signUp(email.trim(), password);
        if (!r.signedIn) setInfo(t("plat.auth.confirm"));
      } else {
        await signIn(email.trim(), password);
      }
    } catch (err) {
      const key = `plat.authErrors.${err.code}`;
      const text = t(key);
      setError(text === key ? t("plat.authErrors.unknown") : text);
    } finally {
      setBusy(false);
    }
  };

  return (
    <PlatShell>
      <form className="p-card auth" onSubmit={submit}>
        <h1>{up ? t("plat.auth.titleUp") : t("plat.auth.titleIn")}</h1>
        <p className="muted">{t("plat.auth.lead")}</p>
        <label className="p-field">
          <span>{t("plat.auth.email")}</span>
          <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="p-field">
          <span>{t("plat.auth.password")}</span>
          <input
            type="password"
            required
            minLength={6}
            autoComplete={up ? "new-password" : "current-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {up && <small>{t("plat.auth.passwordHint")}</small>}
        </label>
        {error && <p className="err" role="alert">{error}</p>}
        {info && <p className="ok" role="status">{info}</p>}
        <button type="submit" className="p-btn primary" disabled={busy}>
          {busy ? t("plat.auth.working") : up ? t("plat.auth.submitUp") : t("plat.auth.submitIn")}
        </button>
        <a className="p-link" href={up ? "#/login" : "#/signup"}>
          {up ? t("plat.auth.toIn") : t("plat.auth.toUp")}
        </a>
      </form>
    </PlatShell>
  );
}
