import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/stix-two-text/400.css";
import "@fontsource/stix-two-text/400-italic.css";
import "@fontsource/stix-two-text/500.css";
import "@fontsource/stix-two-text/600.css";
import "@fontsource-variable/source-sans-3/wght.css";
import "@fontsource-variable/source-sans-3/wght-italic.css";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/app.css";
import { App } from "./App";
import { CorpusProvider } from "./corpus";
import { watchLongLines } from "./longLines";
import { parse } from "./router";
import { installWay } from "./way/way";
import { PLACE } from "./words";

installWay({
  page: (hash) => {
    const route = parse(hash);
    return route.view === "read" ? `read:${route.edition}` : route.view;
  },
  label: (hash) => {
    const route = parse(hash);
    return route.view === "read" ? PLACE[route.edition] : PLACE[route.view];
  },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <CorpusProvider>
      <App />
    </CorpusProvider>
  </StrictMode>,
);

watchLongLines();
