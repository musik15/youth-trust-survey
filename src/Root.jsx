import App from "./App.jsx";
import Landing from "./pages/Landing.jsx";
import { useRoute } from "./lib/router.js";
import AuthPage from "./pages/AuthPage.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import Editor from "./pages/Editor.jsx";
import Manage from "./pages/Manage.jsx";
import ResultsPage from "./pages/ResultsPage.jsx";
import Take from "./pages/Take.jsx";
import PlatShell from "./components/PlatShell.jsx";

// Home is the portfolio page, the course survey has its own address, everything else is the survey platform.
export default function Root() {
  const route = useRoute();
  switch (route.name) {
    case "home":
      return <Landing />;
    case "course":
      return <App />;
    case "auth":
      return <AuthPage key={route.mode} mode={route.mode} />;
    case "dashboard":
      return <Dashboard />;
    case "editor":
      return <Editor key={route.id || "new"} id={route.id} />;
    case "manage":
      return <Manage key={route.id} id={route.id} />;
    case "take":
      return <Take key={route.slug} slug={route.slug} />;
    case "results":
      return <ResultsPage key={route.slug} slug={route.slug} />;
    default:
      return (
        <PlatShell>
          <div className="p-card"><p className="muted">404</p><a className="p-link" href="#/">Home</a></div>
        </PlatShell>
      );
  }
}
