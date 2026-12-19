import { useEffect, useState } from "react";

// Hash routes (#/my, #/s/abc123), so the site works on any static host without server rewrites.
//   ""                 the portfolio landing page (home)
//   #/youth-trust      the political science course survey
//   #/login, #/signup  sign in, create an account
//   #/my               my surveys
//   #/my/new           new survey
//   #/my/<id>          one of my surveys: link, status, results, compare groups
//   #/my/<id>/edit     edit it
//   #/s/<slug>         answer a survey
//   #/s/<slug>/results public results
export function parseHash(hash) {
  const parts = String(hash || "")
    .replace(/^#\/?/, "")
    .split("?")[0]
    .split("/")
    .filter(Boolean)
    .map((p) => {
      try {
        return decodeURIComponent(p);
      } catch {
        return p;
      }
    });
  const [a, b, c] = parts;
  if (!a) return { name: "home" };
  if (a === "youth-trust" && !b) return { name: "course" };
  if (a === "login" || a === "signup") return { name: "auth", mode: a };
  if (a === "my") {
    if (!b) return { name: "dashboard" };
    if (b === "new") return { name: "editor", id: null };
    if (c === "edit") return { name: "editor", id: b };
    if (!c) return { name: "manage", id: b };
  }
  if (a === "s" && b) {
    if (!c) return { name: "take", slug: b };
    if (c === "results") return { name: "results", slug: b };
  }
  return { name: "notfound" };
}

export function navigate(path) {
  window.location.hash = path.startsWith("#") ? path : `#${path}`;
}

export function useRoute() {
  const [route, setRoute] = useState(() => parseHash(window.location.hash));
  useEffect(() => {
    const on = () => {
      setRoute(parseHash(window.location.hash));
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return route;
}

// The address people open to answer a survey.
export function surveyLink(slug) {
  return `${window.location.origin}${window.location.pathname}#/s/${slug}`;
}
export function resultsLink(slug) {
  return `${surveyLink(slug)}/results`;
}
