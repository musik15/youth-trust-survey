import React from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/onest";
import Root from "./Root.jsx";
import { I18nProvider } from "./i18n/index.jsx";
import "./styles.css";

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <I18nProvider>
      <Root />
    </I18nProvider>
  </React.StrictMode>
);
