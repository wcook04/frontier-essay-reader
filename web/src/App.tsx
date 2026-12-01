import { lazy, Suspense, useEffect, useState } from "react";
import { ReadPage } from "./read/ReadPage";
import { useRoute } from "./router";
import { SearchPalette } from "./SearchPalette";
import { TopBar } from "./TopBar";
import { KeysSheet } from "./KeysSheet";
import { AboutSheet } from "./AboutSheet";
import { TermTip } from "./glossary/TermTip";

const ComparePage = lazy(() => import("./compare/ComparePage").then((m) => ({ default: m.ComparePage })));
const MapPage = lazy(() => import("./map/MapPage").then((m) => ({ default: m.MapPage })));
const TimelinePage = lazy(() => import("./timeline/TimelinePage").then((m) => ({ default: m.TimelinePage })));
const QuestionsPage = lazy(() => import("./questions/QuestionsPage").then((m) => ({ default: m.QuestionsPage })));
const BackgroundPage = lazy(() => import("./background/BackgroundPage").then((m) => ({ default: m.BackgroundPage })));
const SourcesPage = lazy(() => import("./sources/SourcesPage").then((m) => ({ default: m.SourcesPage })));

const editable = (target: EventTarget | null) => target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

export function App() {
  const route = useRoute();
  const [search, setSearch] = useState(false);
  const [keys, setKeys] = useState(false);
  const [about, setAbout] = useState(false);

  useEffect(() => {
    document.documentElement.dataset.view = route.view;
  }, [route.view]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearch(true);
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey || editable(event.target)) return;
      if (event.key === "/") {
        event.preventDefault();
        setSearch(true);
      } else if (event.key === "?") setKeys(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="app">
      <a className="skip-link" href="#main">
        Skip to the text
      </a>
      <TopBar route={route} onSearch={() => setSearch(true)} onAbout={() => setAbout(true)} />
      <main id="main" tabIndex={-1}>
        <Suspense fallback={<p className="app-state">Loading</p>}>
          {route.view === "read" && <ReadPage route={route} />}
          {route.view === "compare" && <ComparePage route={route} />}
          {route.view === "map" && <MapPage route={route} />}
          {route.view === "sources" && <SourcesPage route={route} />}
          {route.view === "timeline" && <TimelinePage route={route} />}
          {route.view === "questions" && <QuestionsPage route={route} />}
          {route.view === "background" && <BackgroundPage route={route} />}
        </Suspense>
      </main>
      {search && <SearchPalette onClose={() => setSearch(false)} />}
      {keys && <KeysSheet onClose={() => setKeys(false)} />}
      {about && <AboutSheet onClose={() => setAbout(false)} />}
      <TermTip />
    </div>
  );
}
